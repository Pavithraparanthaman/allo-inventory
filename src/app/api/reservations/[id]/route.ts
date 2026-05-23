import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  try {
    const reservation = await prisma.reservation.findUnique({
      where: { id },
      include: {
        product: true,
      },
    });

    if (!reservation) {
      return NextResponse.json(
        { error: "Reservation not found." },
        { status: 404 }
      );
    }

    // Lazy expiry check
    if (
      reservation.status === "PENDING" &&
      new Date() > reservation.expiresAt
    ) {
      await prisma.$transaction(async (tx) => {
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
      });

      reservation.status = "RELEASED";
    }

    // Fetch warehouse info
    const stock = await prisma.stock.findFirst({
      where: {
        productId: reservation.productId,
        warehouseId: reservation.warehouseId,
      },
      include: { warehouse: true },
    });

    return NextResponse.json({
      id: reservation.id,
      productId: reservation.productId,
      warehouseId: reservation.warehouseId,
      quantity: reservation.quantity,
      status: reservation.status,
      expiresAt: reservation.expiresAt.toISOString(),
      createdAt: reservation.createdAt.toISOString(),
      product: {
        id: reservation.product.id,
        name: reservation.product.name,
        description: reservation.product.description,
        imageUrl: reservation.product.imageUrl,
        price: reservation.product.price,
      },
      warehouseName: stock?.warehouse.name ?? "Unknown Warehouse",
    });
  } catch (error) {
    console.error("[GET /api/reservations/:id]", error);
    return NextResponse.json(
      { error: "Failed to fetch reservation" },
      { status: 500 }
    );
  }
}
