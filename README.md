# Allo Inventory — Take-Home Exercise

A Next.js inventory reservation platform with race-condition-free stock management across multiple warehouses.

**Live URL:** `https://allo-inventory.vercel.app` _(update after deploy)_  
**GitHub:** `https://github.com/Pavithraparanthaman/allo-inventory`

---

## Running Locally

### 1. Clone & install

```bash
git clone https://github.com/Pavithraparanthaman/allo-inventory
cd allo-inventory
npm install
```

### 2. Environment variables

Copy `.env.example` to `.env.local` and fill in your values:

```bash
cp .env.example .env.local
```

```env
# Supabase connection pooling URL (for runtime queries via PgBouncer)
DATABASE_URL="postgresql://postgres.xxx:password@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true"

# Supabase direct URL (for migrations — bypasses PgBouncer)
DIRECT_URL="postgresql://postgres.xxx:password@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres"

# Upstash Redis
UPSTASH_REDIS_REST_URL="https://accurate-pika-81758.upstash.io"
UPSTASH_REDIS_REST_TOKEN="your-token"

# Any random string — protects the cron endpoint in production
CRON_SECRET="my-super-secret"
```

> **Why two Postgres URLs?**  
> Supabase routes port 6543 through PgBouncer (connection pooling — required for serverless). Port 5432 is a direct connection. Prisma Migrate must use the direct URL because it needs DDL-level access that PgBouncer's transaction mode doesn't support.

### 3. Run migrations & seed

```bash
npm run db:push    # push schema to Supabase (no migration files)
npm run db:seed    # seed 3 warehouses + 6 products with stock
```

### 4. Start dev server

```bash
npm run dev
# → http://localhost:3000
```

---

## API Reference

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/products` | List all products with per-warehouse stock |
| `GET` | `/api/warehouses` | List all warehouses |
| `POST` | `/api/reservations` | Create a reservation (409 if insufficient stock) |
| `GET` | `/api/reservations/:id` | Fetch a reservation (triggers lazy expiry) |
| `POST` | `/api/reservations/:id/confirm` | Confirm payment (410 if expired) |
| `POST` | `/api/reservations/:id/release` | Release early (cancel) |
| `GET` | `/api/cron/expire-reservations` | Called by Vercel Cron every minute |

---

## Concurrency — How It Works

This is the core of the exercise. Two simultaneous requests for the last unit must result in exactly one success and one 409.

### Layer 1: Distributed Lock (Redis)

When a reservation request arrives, we attempt to acquire a Redis lock keyed on `lock:{productId}:{warehouseId}`:

```ts
const result = await redis.set(`lock:${key}`, "1", { nx: true, ex: 5 });
// nx = only set if not exists → atomic compare-and-set
// ex = 5 second TTL → auto-release if something crashes
```

`SET ... NX` is atomic in Redis. Only one process can win. Losers get a 409 immediately without touching Postgres.

### Layer 2: Postgres Row-Level Lock (FOR UPDATE)

Inside a Prisma transaction, we use `SELECT ... FOR UPDATE` to lock the stock row at the database level:

```sql
SELECT id, total, reserved
FROM "Stock"
WHERE "productId" = $1 AND "warehouseId" = $2
FOR UPDATE
```

This ensures that even if the Redis lock is somehow bypassed (e.g., Redis flaps), the database transaction will serialize concurrent writers. Only after the lock is held do we check `total - reserved >= quantity` and increment `reserved`.

**Why both layers?**  
Redis gives us fast fail-fast behavior (no Postgres roundtrip for obvious conflicts). The `FOR UPDATE` is the actual safety net — defense in depth.

### What happens on success?

```
POST /api/reservations
  → acquire Redis lock
  → BEGIN TRANSACTION
  → SELECT stock FOR UPDATE      ← row is locked
  → check available >= quantity
  → UPDATE stock SET reserved += quantity
  → INSERT reservation (status=PENDING, expiresAt=now+10min)
  → COMMIT
  → release Redis lock
  → return 201
```

---

## Reservation Expiry

### Production: Vercel Cron

`vercel.json` schedules `/api/cron/expire-reservations` to run **every minute**:

```json
{
  "crons": [{ "path": "/api/cron/expire-reservations", "schedule": "* * * * *" }]
}
```

The cron handler finds all `PENDING` reservations with `expiresAt < now`, then for each one atomically:
1. Sets `status = RELEASED`
2. Decrements `stock.reserved` by the reservation's quantity

The endpoint is protected by a `CRON_SECRET` bearer token in production so only Vercel can call it.

### Defense: Lazy Cleanup on Read

`GET /api/reservations/:id` and `POST /api/reservations/:id/confirm` both check expiry inline. If the cron hasn't run yet and a reservation is stale, the read handler releases it and the confirm handler returns 410.

This means expiry is **eventually consistent within 1 minute** via cron, and **immediately consistent** when the reservation is accessed.

---

## Idempotency (Bonus)

`POST /api/reservations` and `POST /api/reservations/:id/confirm` support the `Idempotency-Key` header.

If a client sends a request with `Idempotency-Key: <uuid>`:
1. We first look up the key in the `IdempotencyKey` table.
2. If found, we return the original stored response immediately (no side effects replayed).
3. If not found, we process the request normally, then store `{ key, reservationId, response }`.

This handles retries safely — a network blip during checkout won't create a second reservation.

The frontend generates idempotency keys as `${productId}-${warehouseId}-${Date.now()}` for reservations and `confirm-${id}-${Date.now()}` for confirms.

---

## Data Model

```
Warehouse        Product
    │                │
    └──── Stock ─────┘   (total, reserved)
              │
         Reservation ──── IdempotencyKey
      (PENDING | CONFIRMED | RELEASED)
```

- **Stock.reserved** tracks units currently on hold. `available = total - reserved`.
- On **confirm**: both `total` and `reserved` are decremented (the unit is permanently sold).
- On **release**: only `reserved` is decremented (unit returns to available pool).

---

## Trade-offs & What I'd Do Differently

### What I'd change with more time

1. **Pagination** on `/api/products` — with thousands of SKUs this needs cursor-based pagination.
2. **WebSocket or SSE** for real-time stock updates — right now the product page is a one-time fetch. A websocket broadcast on stock changes would keep inventory counts live across all open browsers.
3. **Quantity selector** — the UI currently reserves exactly 1 unit. Multi-unit support is in the data model but not the UI.
4. **Payment simulation** — a mock payment step (with random 3DS delay) would better demonstrate the race window the reservation solves.
5. **Monitoring** — a dead letter queue for failed cron releases, and alerting on reservation→confirm conversion rate.

### Trade-offs made

- **Redis + FOR UPDATE** instead of Postgres advisory locks only. Advisory locks are simpler but Redis gives us the fast-reject path that matters at scale.
- **Cron every minute** instead of a worker with a priority queue. A proper queue (e.g., BullMQ with delayed jobs) would fire expiry at the exact second, but Vercel Cron is zero-infrastructure and good enough for a 10-minute window with 1-minute resolution.
- **Lazy cleanup on read** as belt-and-suspenders — the stock is never permanently stranded even if cron fails.
- **No payment service** — out of scope, but the confirm endpoint is the seam where you'd call Razorpay/Stripe and only confirm if the payment webhook succeeds.

---

## Stack

| Concern | Choice |
|---------|--------|
| Framework | Next.js 15 (App Router) |
| Language | TypeScript end-to-end |
| ORM | Prisma |
| Database | Supabase (managed Postgres) |
| Caching / Locking | Upstash (managed Redis) |
| Validation | Zod |
| Styling | Tailwind CSS + custom CSS vars |
| Hosting | Vercel |
| Expiry | Vercel Cron + lazy cleanup |
