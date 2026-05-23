import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";

// This route is called by Vercel Cron every minute
// Configure in vercel.json: { "crons": [{ "path": "/api/cron/expire-reservations", "schedule": "* * * * *" }] }
export async function GET(req: NextRequest) {
  // Verify this is called by Vercel Cron (in production)
  if (process.env.NODE_ENV === "production") {
    const authHeader = req.headers.get("authorization");
    if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  try {
    const now = new Date();

    // Find all expired pending reservations
    const expiredReservations = await prisma.reservation.findMany({
      where: {
        status: "PENDING",
        expiresAt: { lt: now },
      },
    });

    if (expiredReservations.length === 0) {
      return NextResponse.json({ released: 0, message: "No expired reservations." });
    }

    // Release each one in a transaction
    let released = 0;
    for (const reservation of expiredReservations) {
      try {
        await prisma.$transaction(async (tx) => {
          await tx.reservation.update({
            where: { id: reservation.id },
            data: { status: "RELEASED" },
          });
          await tx.stock.updateMany({
            where: {
              productId: reservation.productId,
              warehouseId: reservation.warehouseId,
            },
            data: { reserved: { decrement: reservation.quantity } },
          });
        });
        released++;
      } catch (err) {
        console.error(`Failed to release reservation ${reservation.id}:`, err);
      }
    }

    console.log(`[CRON] Released ${released} expired reservations`);
    return NextResponse.json({ released, total: expiredReservations.length });
  } catch (error) {
    console.error("[CRON /api/cron/expire-reservations]", error);
    return NextResponse.json({ error: "Cron job failed" }, { status: 500 });
  }
}
