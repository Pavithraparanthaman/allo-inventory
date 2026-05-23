import { Redis } from "@upstash/redis";

export const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL!,
  token: process.env.UPSTASH_REDIS_REST_TOKEN!,
});

export const LOCK_TTL = 5; // seconds
export const RESERVATION_TTL = 10 * 60; // 10 minutes in seconds

/**
 * Acquire a distributed lock for a product+warehouse combo.
 * Returns true if lock was acquired, false if already held.
 */
export async function acquireLock(key: string): Promise<boolean> {
  const result = await redis.set(`lock:${key}`, "1", {
    nx: true, // Only set if not exists
    ex: LOCK_TTL,
  });
  return result === "OK";
}

/**
 * Release a distributed lock.
 */
export async function releaseLock(key: string): Promise<void> {
  await redis.del(`lock:${key}`);
}
