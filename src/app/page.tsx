"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import type { ProductWithStock } from "@/lib/types";

function formatPrice(price: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(price);
}

function StockBadge({ available }: { available: number }) {
  if (available === 0) return <span className="badge-out">Out of Stock</span>;
  if (available <= 3) return <span className="badge-low">Only {available} left</span>;
  return <span className="badge-available">{available} available</span>;
}

function ProductCard({
  product,
  onReserve,
}: {
  product: ProductWithStock;
  onReserve: (productId: string, warehouseId: string) => void;
}) {
  const [selectedWarehouse, setSelectedWarehouse] = useState(
    product.stocks[0]?.warehouseId ?? ""
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedStock = product.stocks.find(
    (s) => s.warehouseId === selectedWarehouse
  );
  const available = selectedStock?.available ?? 0;

  const handleReserve = async () => {
    setError(null);
    setLoading(true);
    try {
      await onReserve(product.id, selectedWarehouse);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to reserve");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="card flex flex-col overflow-hidden animate-fade-in-up">
      {/* Product Image */}
      <div className="relative overflow-hidden" style={{ aspectRatio: "4/3" }}>
        {product.imageUrl ? (
          <img
            src={product.imageUrl}
            alt={product.name}
            className="w-full h-full object-cover transition-transform duration-500 hover:scale-105"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-[#1a1a2e]">
            <svg className="w-16 h-16 opacity-20" fill="currentColor" viewBox="0 0 24 24">
              <path d="M20 7H4a2 2 0 00-2 2v10a2 2 0 002 2h16a2 2 0 002-2V9a2 2 0 00-2-2zM4 5h16V4H4v1z" />
            </svg>
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#0a0a0f] via-transparent to-transparent opacity-60" />
        <div className="absolute top-3 right-3">
          <StockBadge available={available} />
        </div>
      </div>

      {/* Content */}
      <div className="flex flex-col flex-1 p-5 gap-4">
        <div>
          <h3
            className="text-lg font-bold leading-tight mb-1"
            style={{ fontFamily: "var(--font-syne)" }}
          >
            {product.name}
          </h3>
          <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
            {product.description}
          </p>
        </div>

        <div className="text-2xl font-bold" style={{ fontFamily: "var(--font-syne)", color: "var(--accent-bright)" }}>
          {formatPrice(product.price)}
        </div>

        {/* Warehouse selector */}
        {product.stocks.length > 0 && (
          <div>
            <p
              className="text-xs uppercase tracking-widest mb-2"
              style={{ color: "var(--text-secondary)" }}
            >
              Ship from warehouse
            </p>
            <div className="flex flex-col gap-2">
              {product.stocks.map((stock) => (
                <label
                  key={stock.warehouseId}
                  className="flex items-center justify-between p-3 rounded-lg cursor-pointer transition-all"
                  style={{
                    border: `1px solid ${
                      selectedWarehouse === stock.warehouseId
                        ? "var(--accent)"
                        : "var(--border)"
                    }`,
                    background:
                      selectedWarehouse === stock.warehouseId
                        ? "var(--accent-glow)"
                        : "transparent",
                  }}
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="radio"
                      name={`warehouse-${product.id}`}
                      value={stock.warehouseId}
                      checked={selectedWarehouse === stock.warehouseId}
                      onChange={() => setSelectedWarehouse(stock.warehouseId)}
                      className="accent-purple-500"
                    />
                    <div>
                      <p className="text-sm font-medium">{stock.warehouseName}</p>
                      <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                        {stock.location}
                      </p>
                    </div>
                  </div>
                  <StockBadge available={stock.available} />
                </label>
              ))}
            </div>
          </div>
        )}

        {error && (
          <div
            className="text-sm p-3 rounded-lg"
            style={{
              background: "var(--danger-glow)",
              color: "var(--danger)",
              border: "1px solid rgba(225,112,85,0.3)",
            }}
          >
            ⚠ {error}
          </div>
        )}

        <button
          className="btn-primary w-full mt-auto"
          onClick={handleReserve}
          disabled={loading || available === 0}
        >
          {loading ? (
            <span className="flex items-center justify-center gap-2">
              <svg className="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.4 0 0 5.4 0 12h4z" />
              </svg>
              Reserving...
            </span>
          ) : available === 0 ? (
            "Out of Stock"
          ) : (
            "Reserve — 10 min hold"
          )}
        </button>
      </div>
    </div>
  );
}

export default function HomePage() {
  const router = useRouter();
  const [products, setProducts] = useState<ProductWithStock[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchProducts = useCallback(async () => {
    try {
      const res = await fetch("/api/products");
      if (!res.ok) throw new Error("Failed to load products");
      const data = await res.json();
      setProducts(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchProducts();
  }, [fetchProducts]);

  const handleReserve = async (productId: string, warehouseId: string) => {
    const idempotencyKey = `${productId}-${warehouseId}-${Date.now()}`;
    const res = await fetch("/api/reservations", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify({ productId, warehouseId, quantity: 1 }),
    });

    const data = await res.json();

    if (!res.ok) {
      if (res.status === 409) {
        throw new Error(data.error || "Not enough stock available.");
      }
      throw new Error(data.error || "Reservation failed.");
    }

    // Refresh products to reflect new reserved count
    fetchProducts();
    router.push(`/reservation/${data.id}`);
  };

  return (
    <div className="min-h-screen relative z-10">
      {/* Header */}
      <header
        className="sticky top-0 z-50 backdrop-blur-xl"
        style={{
          background: "rgba(10, 10, 15, 0.85)",
          borderBottom: "1px solid var(--border)",
        }}
      >
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div
              className="w-8 h-8 rounded-lg flex items-center justify-center"
              style={{ background: "var(--accent)" }}
            >
              <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
              </svg>
            </div>
            <span
              className="text-xl font-bold"
              style={{ fontFamily: "var(--font-syne)" }}
            >
              Allo
            </span>
          </div>
          <div
            className="text-sm px-3 py-1 rounded-full"
            style={{
              background: "var(--accent-glow)",
              color: "var(--accent-bright)",
              border: "1px solid rgba(108,92,231,0.3)",
            }}
          >
            Inventory Live
          </div>
        </div>
      </header>

      {/* Hero */}
      <div className="max-w-7xl mx-auto px-6 pt-16 pb-10">
        <div className="animate-fade-in-up">
          <p
            className="text-xs uppercase tracking-widest mb-3"
            style={{ color: "var(--accent-bright)" }}
          >
            Multi-warehouse inventory
          </p>
          <h1
            className="text-5xl font-bold leading-tight mb-4"
            style={{ fontFamily: "var(--font-syne)" }}
          >
            Reserve before
            <br />
            someone else does.
          </h1>
          <p className="text-lg max-w-xl" style={{ color: "var(--text-secondary)" }}>
            Your cart holds items for 10 minutes. No double-selling. No disappointment
            at checkout.
          </p>
        </div>
      </div>

      {/* Products */}
      <main className="max-w-7xl mx-auto px-6 pb-24">
        {loading && (
          <div className="flex items-center justify-center py-24">
            <div className="flex flex-col items-center gap-4">
              <svg className="animate-spin h-10 w-10" style={{ color: "var(--accent)" }} fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.4 0 0 5.4 0 12h4z" />
              </svg>
              <p style={{ color: "var(--text-secondary)" }}>Loading inventory...</p>
            </div>
          </div>
        )}

        {error && (
          <div
            className="p-6 rounded-2xl text-center"
            style={{
              background: "var(--danger-glow)",
              border: "1px solid rgba(225,112,85,0.3)",
              color: "var(--danger)",
            }}
          >
            <p className="font-semibold mb-2">Failed to load products</p>
            <p className="text-sm">{error}</p>
            <button
              onClick={fetchProducts}
              className="mt-4 text-sm underline"
            >
              Try again
            </button>
          </div>
        )}

        {!loading && !error && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {products.map((product, i) => (
              <div
                key={product.id}
                style={{ animationDelay: `${i * 80}ms` }}
              >
                <ProductCard product={product} onReserve={handleReserve} />
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
