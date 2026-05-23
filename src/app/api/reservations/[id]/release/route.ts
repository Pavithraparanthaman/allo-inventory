import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  try {
    const result = await prisma.$transaction(async (tx) => {
      const reservations = await tx.$queryRaw<
        {
          id: string;
          status: string;
          productId: string;
          warehouseId: string;
          quantity: number;
        }[]
      >`
        SELECT id, status, "productId", "warehouseId", quantity
        FROM "Reservation"
        WHERE id = ${id}
        FOR UPDATE
      `;

      if (reservations.length === 0) {
        throw new Error("NOT_FOUND");
      }

      const reservation = reservations[0];

      if (reservation.status === "CONFIRMED") {
        throw new Error("ALREADY_CONFIRMED");
      }

      if (reservation.status === "RELEASED") {
        // Idempotent: already released
        return reservation;
      }

      // Release: update status and decrement reserved count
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

      return reservation;
    });

    return NextResponse.json({
      id: result.id,
      status: "RELEASED",
      message: "Reservation released. Stock is available again.",
    });
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "NOT_FOUND") {
        return NextResponse.json(
          { error: "Reservation not found." },
          { status: 404 }
        );
      }
      if (error.message === "ALREADY_CONFIRMED") {
        return NextResponse.json(
          { error: "Cannot release a confirmed reservation." },
          { status: 409 }
        );
      }
    }
    console.error("[POST /api/reservations/:id/release]", error);
    return NextResponse.json(
      { error: "Failed to release reservation" },
      { status: 500 }
    );
  }
}
