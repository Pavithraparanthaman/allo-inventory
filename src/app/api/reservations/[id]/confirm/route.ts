import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const idempotencyKey = req.headers.get("Idempotency-Key");

  // --- BONUS: Idempotency check ---
  if (idempotencyKey) {
    const existing = await prisma.idempotencyKey.findUnique({
      where: { key: idempotencyKey },
    });
    if (existing) {
      return NextResponse.json(existing.response, { status: 200 });
    }
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      // Lock the reservation row
      const reservations = await tx.$queryRaw<
        {
          id: string;
          status: string;
          expiresAt: Date;
          productId: string;
          warehouseId: string;
          quantity: number;
        }[]
      >`
        SELECT id, status, "expiresAt", "productId", "warehouseId", quantity
        FROM "Reservation"
        WHERE id = ${id}
        FOR UPDATE
      `;

      if (reservations.length === 0) {
        throw new Error("NOT_FOUND");
      }

      const reservation = reservations[0];

      if (reservation.status === "CONFIRMED") {
        // Already confirmed — idempotent success
        return { ...reservation, alreadyConfirmed: true };
      }

      if (reservation.status === "RELEASED") {
        throw new Error("ALREADY_RELEASED");
      }

      // Check expiry
      if (new Date() > new Date(reservation.expiresAt)) {
        // Lazy expiry: release the reservation now
        await tx.reservation.update({
          where: { id },
          data: { status: "RELEASED" },
        });
        await tx.stock.updateMany({
          where: {
            productId: reservation.productId,
            warehouseId: reservation.warehouseId,
          },
          data: { reserved: { decrement: reservation.quantity } },
        });
        throw new Error("EXPIRED");
      }

      // Confirm: status → CONFIRMED, decrement total stock & reserved
      await tx.reservation.update({
        where: { id },
        data: { status: "CONFIRMED" },
      });

      // Decrement both reserved AND total (permanently sold)
      await tx.stock.updateMany({
        where: {
          productId: reservation.productId,
          warehouseId: reservation.warehouseId,
        },
        data: {
          total: { decrement: reservation.quantity },
          reserved: { decrement: reservation.quantity },
        },
      });

      return reservation;
    });

    const responseBody = {
      id: result.id,
      status: "CONFIRMED",
      message: "Reservation confirmed. Order placed successfully.",
    };

    if (idempotencyKey) {
      await prisma.idempotencyKey.upsert({
        where: { key: idempotencyKey },
        create: {
          key: idempotencyKey,
          reservationId: id,
          response: responseBody,
        },
        update: {},
      });
    }

    return NextResponse.json(responseBody, { status: 200 });
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "NOT_FOUND") {
        return NextResponse.json(
          { error: "Reservation not found." },
          { status: 404 }
        );
      }
      if (error.message === "EXPIRED") {
        return NextResponse.json(
          { error: "Reservation has expired. The hold has been released." },
          { status: 410 }
        );
      }
      if (error.message === "ALREADY_RELEASED") {
        return NextResponse.json(
          { error: "Reservation was already released." },
          { status: 410 }
        );
      }
    }
    console.error("[POST /api/reservations/:id/confirm]", error);
    return NextResponse.json(
      { error: "Failed to confirm reservation" },
      { status: 500 }
    );
  }
}
