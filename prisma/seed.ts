import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  console.log("🌱 Seeding database...");

  // Clean up existing data
  await prisma.idempotencyKey.deleteMany();
  await prisma.reservation.deleteMany();
  await prisma.stock.deleteMany();
  await prisma.product.deleteMany();
  await prisma.warehouse.deleteMany();

  // Create warehouses
  const warehouseA = await prisma.warehouse.create({
    data: {
      name: "Mumbai Central",
      location: "Mumbai, Maharashtra",
    },
  });

  const warehouseB = await prisma.warehouse.create({
    data: {
      name: "Delhi North",
      location: "New Delhi, Delhi",
    },
  });

  const warehouseC = await prisma.warehouse.create({
    data: {
      name: "Bengaluru Hub",
      location: "Bengaluru, Karnataka",
    },
  });

  console.log("✅ Warehouses created");

  // Create products
  const products = await Promise.all([
    prisma.product.create({
      data: {
        name: "Sony WH-1000XM5 Headphones",
        description:
          "Industry-leading noise canceling with Speak-to-Chat technology. 30-hour battery life.",
        price: 24999,
        imageUrl:
          "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=400&q=80",
      },
    }),
    prisma.product.create({
      data: {
        name: "Apple AirPods Pro (2nd Gen)",
        description:
          "Active Noise Cancellation, Adaptive Transparency, Personalized Spatial Audio.",
        price: 19999,
        imageUrl:
          "https://images.unsplash.com/photo-1572635196237-14b3f281503f?w=400&q=80",
      },
    }),
    prisma.product.create({
      data: {
        name: "Samsung Galaxy Watch 6",
        description:
          "Advanced health monitoring, sleek design, and seamless connectivity.",
        price: 27999,
        imageUrl:
          "https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=400&q=80",
      },
    }),
    prisma.product.create({
      data: {
        name: "Logitech MX Master 3S",
        description:
          "Ultra-fast scrolling, quiet clicks, ergonomic design for all-day comfort.",
        price: 8999,
        imageUrl:
          "https://images.unsplash.com/photo-1527864550417-7fd91fc51a46?w=400&q=80",
      },
    }),
    prisma.product.create({
      data: {
        name: "Kindle Paperwhite (11th Gen)",
        description:
          "300 ppi glare-free display, waterproof, weeks of battery life.",
        price: 13999,
        imageUrl:
          "https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=400&q=80",
      },
    }),
    prisma.product.create({
      data: {
        name: 'iPad Air 11" M2',
        description:
          "Powerful M2 chip, stunning Liquid Retina display, all-day battery.",
        price: 59999,
        imageUrl:
          "https://images.unsplash.com/photo-1544244015-0df4b3ffc6b0?w=400&q=80",
      },
    }),
  ]);

  console.log("✅ Products created");

  // Create stock levels
  const stockData = [
    // Sony Headphones
    { productId: products[0].id, warehouseId: warehouseA.id, total: 15, reserved: 0 },
    { productId: products[0].id, warehouseId: warehouseB.id, total: 8, reserved: 0 },
    { productId: products[0].id, warehouseId: warehouseC.id, total: 3, reserved: 0 },
    // AirPods Pro
    { productId: products[1].id, warehouseId: warehouseA.id, total: 20, reserved: 0 },
    { productId: products[1].id, warehouseId: warehouseB.id, total: 5, reserved: 0 },
    // Samsung Watch
    { productId: products[2].id, warehouseId: warehouseA.id, total: 1, reserved: 0 },
    { productId: products[2].id, warehouseId: warehouseC.id, total: 12, reserved: 0 },
    // Logitech Mouse
    { productId: products[3].id, warehouseId: warehouseA.id, total: 30, reserved: 0 },
    { productId: products[3].id, warehouseId: warehouseB.id, total: 25, reserved: 0 },
    { productId: products[3].id, warehouseId: warehouseC.id, total: 18, reserved: 0 },
    // Kindle
    { productId: products[4].id, warehouseId: warehouseB.id, total: 2, reserved: 0 },
    { productId: products[4].id, warehouseId: warehouseC.id, total: 7, reserved: 0 },
    // iPad
    { productId: products[5].id, warehouseId: warehouseA.id, total: 4, reserved: 0 },
    { productId: products[5].id, warehouseId: warehouseB.id, total: 2, reserved: 0 },
  ];

  await prisma.stock.createMany({ data: stockData });

  console.log("✅ Stock levels created");
  console.log("🎉 Seeding complete!");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
