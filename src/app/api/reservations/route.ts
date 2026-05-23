import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { acquireLock, releaseLock, RESERVATION_TTL } from "@/lib/redis";

const ReserveSchema = z.object({
  productId: z.string().min(1),
  warehouseId: z.string().min(1),
  quantity: z.number().int().positive().default(1),
});

export async function POST(req: NextRequest) {
  const idempotencyKey = req.headers.get("Idempotency-Key");

  // --- BONUS: Idempotency check ---
  if (idempotencyKey) {
    const existing = await prisma.idempotencyKey.findUnique({
      where: { key: idempotencyKey },
      include: { reservation: true },
    });
    if (existing) {
      return NextResponse.json(existing.response, { status: 200 });
    }
  }

  // --- Parse & validate body ---
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = ReserveSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation error", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { productId, warehouseId, quantity } = parsed.data;
  const lockKey = `${productId}:${warehouseId}`;

  // --- Acquire distributed lock ---
  const locked = await acquireLock(lockKey);
  if (!locked) {
    return NextResponse.json(
      { error: "Another reservation is in progress. Please try again." },
      { status: 409 }
    );
  }

  try {
    // --- Check stock availability using a transaction ---
    const result = await prisma.$transaction(async (tx) => {
      // Lock the stock row with a FOR UPDATE to prevent concurrent reads
      // We use raw SQL to achieve row-level locking
      const stocks = await tx.$queryRaw<
        { id: string; total: number; reserved: number }[]
      >`
        SELECT id, total, reserved
        FROM "Stock"
        WHERE "productId" = ${productId}
          AND "warehouseId" = ${warehouseId}
        FOR UPDATE
      `;

      if (stocks.length === 0) {
        throw new Error("STOCK_NOT_FOUND");
      }

      const stock = stocks[0];
      const available = stock.total - stock.reserved;

      if (available < quantity) {
        throw new Error("INSUFFICIENT_STOCK");
      }

      // Increment reserved count
      await tx.stock.update({
        where: { id: stock.id },
        data: { reserved: { increment: quantity } },
      });

      // Create reservation with 10-minute expiry
      const expiresAt = new Date(Date.now() + RESERVATION_TTL * 1000);
      const reservation = await tx.reservation.create({
        data: {
          productId,
          warehouseId,
          quantity,
          status: "PENDING",
          expiresAt,
        },
        include: {
          product: true,
        },
      });

      return reservation;
    });

    const responseBody = {
      id: result.id,
      productId: result.productId,
      warehouseId: result.warehouseId,
      quantity: result.quantity,
      status: result.status,
      expiresAt: result.expiresAt.toISOString(),
      createdAt: result.createdAt.toISOString(),
      product: {
        id: result.product.id,
        name: result.product.name,
        price: result.product.price,
      },
    };

    // --- Store idempotency key if provided ---
    if (idempotencyKey) {
      await prisma.idempotencyKey.create({
        data: {
          key: idempotencyKey,
          reservationId: result.id,
          response: responseBody,
        },
      });
    }

    return NextResponse.json(responseBody, { status: 201 });
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "INSUFFICIENT_STOCK") {
        return NextResponse.json(
          { error: "Not enough stock available for this product in the selected warehouse." },
          { status: 409 }
        );
      }
      if (error.message === "STOCK_NOT_FOUND") {
        return NextResponse.json(
          { error: "Product not found in the selected warehouse." },
          { status: 404 }
        );
      }
    }
    console.error("[POST /api/reservations]", error);
    return NextResponse.json(
      { error: "Failed to create reservation" },
      { status: 500 }
    );
  } finally {
    await releaseLock(lockKey);
  }
}
