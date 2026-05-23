"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useRouter, useParams } from "next/navigation";
import type { ReservationDetail } from "@/lib/types";

function formatPrice(price: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(price);
}

function CountdownTimer({
  expiresAt,
  onExpire,
}: {
  expiresAt: string;
  onExpire: () => void;
}) {
  const [timeLeft, setTimeLeft] = useState<number>(0);
  const calledExpire = useRef(false);

  useEffect(() => {
    const calc = () => {
      const diff = Math.max(0, new Date(expiresAt).getTime() - Date.now());
      setTimeLeft(diff);
      if (diff === 0 && !calledExpire.current) {
        calledExpire.current = true;
        onExpire();
      }
    };

    calc();
    const interval = setInterval(calc, 1000);
    return () => clearInterval(interval);
  }, [expiresAt, onExpire]);

  const totalSeconds = Math.floor(timeLeft / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const percentage = (timeLeft / (10 * 60 * 1000)) * 100;

  const isUrgent = totalSeconds < 60;
  const color = isUrgent ? "var(--danger)" : totalSeconds < 180 ? "var(--warning)" : "var(--accent-bright)";

  return (
    <div className="flex flex-col items-center gap-4 p-6 rounded-2xl"
      style={{
        background: isUrgent ? "var(--danger-glow)" : "var(--accent-glow)",
        border: `1px solid ${isUrgent ? "rgba(225,112,85,0.3)" : "rgba(108,92,231,0.3)"}`,
      }}
    >
      {/* Circular progress */}
      <div className="relative w-28 h-28">
        <svg className="w-full h-full -rotate-90" viewBox="0 0 120 120">
          <circle cx="60" cy="60" r="52" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="8" />
          <circle
            cx="60"
            cy="60"
            r="52"
            fill="none"
            stroke={color}
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={`${2 * Math.PI * 52}`}
            strokeDashoffset={`${2 * Math.PI * 52 * (1 - percentage / 100)}`}
            style={{ transition: "stroke-dashoffset 1s linear" }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span
            className="text-2xl font-bold tabular-nums"
            style={{ fontFamily: "var(--font-syne)", color }}
          >
            {String(minutes).padStart(2, "0")}:{String(seconds).padStart(2, "0")}
          </span>
          <span className="text-xs" style={{ color: "var(--text-secondary)" }}>
            remaining
          </span>
        </div>
      </div>

      <p className="text-sm text-center" style={{ color: "var(--text-secondary)" }}>
        {isUrgent
          ? "⚠ Expiring soon! Complete your purchase."
          : "Your items are reserved. Complete checkout before time runs out."}
      </p>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; style: React.CSSProperties }> = {
    PENDING: {
      label: "⏳ Pending",
      style: {
        background: "var(--accent-glow)",
        color: "var(--accent-bright)",
        border: "1px solid rgba(108,92,231,0.3)",
      },
    },
    CONFIRMED: {
      label: "✓ Confirmed",
      style: {
        background: "var(--success-glow)",
        color: "var(--success)",
        border: "1px solid rgba(0,184,148,0.3)",
      },
    },
    RELEASED: {
      label: "✗ Released",
      style: {
        background: "var(--danger-glow)",
        color: "var(--danger)",
        border: "1px solid rgba(225,112,85,0.3)",
      },
    },
  };

  const config = map[status] ?? map.PENDING;

  return (
    <span
      className="px-4 py-1 rounded-full text-sm font-semibold"
      style={config.style}
    >
      {config.label}
    </span>
  );
}

export default function ReservationPage() {
  const params = useParams();
  const router = useRouter();
  const id = params.id as string;

  const [reservation, setReservation] = useState<ReservationDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState<"confirm" | "release" | null>(null);
  const [toast, setToast] = useState<{
    message: string;
    type: "success" | "error";
  } | null>(null);

  const showToast = (message: string, type: "success" | "error") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  const fetchReservation = useCallback(async () => {
    try {
      const res = await fetch(`/api/reservations/${id}`);
      if (!res.ok) {
        const data = await res.json();
        setError(data.error || "Failed to load reservation");
        return;
      }
      const data = await res.json();
      setReservation(data);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    fetchReservation();
  }, [fetchReservation]);

  const handleConfirm = async () => {
    if (!reservation) return;
    setActionLoading("confirm");
    const idempotencyKey = `confirm-${id}-${Date.now()}`;
    try {
      const res = await fetch(`/api/reservations/${id}/confirm`, {
        method: "POST",
        headers: { "Idempotency-Key": idempotencyKey },
      });
      const data = await res.json();
      if (res.status === 410) {
        showToast(data.error || "Reservation expired.", "error");
        setReservation((prev) => prev ? { ...prev, status: "RELEASED" } : prev);
        return;
      }
      if (!res.ok) {
        showToast(data.error || "Failed to confirm.", "error");
        return;
      }
      setReservation((prev) => prev ? { ...prev, status: "CONFIRMED" } : prev);
      showToast("Order confirmed! Thank you for your purchase. 🎉", "success");
    } finally {
      setActionLoading(null);
    }
  };

  const handleRelease = async () => {
    if (!reservation) return;
    setActionLoading("release");
    try {
      const res = await fetch(`/api/reservations/${id}/release`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Failed to cancel.", "error");
        return;
      }
      setReservation((prev) => prev ? { ...prev, status: "RELEASED" } : prev);
      showToast("Reservation cancelled. Stock has been released.", "success");
    } finally {
      setActionLoading(null);
    }
  };

  const handleExpire = useCallback(() => {
    if (reservation?.status === "PENDING") {
      setReservation((prev) => prev ? { ...prev, status: "RELEASED" } : prev);
      showToast("Your reservation has expired. The hold has been released.", "error");
    }
  }, [reservation?.status]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <svg className="animate-spin h-10 w-10" style={{ color: "var(--accent)" }} fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.4 0 0 5.4 0 12h4z" />
          </svg>
          <p style={{ color: "var(--text-secondary)" }}>Loading reservation...</p>
        </div>
      </div>
    );
  }

  if (error || !reservation) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="card p-8 text-center max-w-md w-full">
          <p className="text-4xl mb-4">🔍</p>
          <h2 className="text-xl font-bold mb-2" style={{ fontFamily: "var(--font-syne)" }}>
            Reservation not found
          </h2>
          <p className="text-sm mb-6" style={{ color: "var(--text-secondary)" }}>
            {error ?? "This reservation doesn't exist or has already been processed."}
          </p>
          <button className="btn-primary" onClick={() => router.push("/")}>
            Back to Products
          </button>
        </div>
      </div>
    );
  }

  const isPending = reservation.status === "PENDING";
  const isConfirmed = reservation.status === "CONFIRMED";
  const isReleased = reservation.status === "RELEASED";

  return (
    <div className="min-h-screen relative z-10">
      {/* Toast */}
      {toast && (
        <div
          className="fixed top-6 right-6 z-50 p-4 rounded-xl shadow-2xl max-w-sm animate-fade-in-up"
          style={{
            background: toast.type === "success" ? "var(--success-glow)" : "var(--danger-glow)",
            border: `1px solid ${toast.type === "success" ? "rgba(0,184,148,0.4)" : "rgba(225,112,85,0.4)"}`,
            color: toast.type === "success" ? "var(--success)" : "var(--danger)",
          }}
        >
          {toast.message}
        </div>
      )}

      {/* Header */}
      <header
        className="sticky top-0 z-40 backdrop-blur-xl"
        style={{
          background: "rgba(10, 10, 15, 0.85)",
          borderBottom: "1px solid var(--border)",
        }}
      >
        <div className="max-w-4xl mx-auto px-6 py-4 flex items-center gap-4">
          <button
            onClick={() => router.push("/")}
            className="flex items-center gap-2 text-sm transition-colors"
            style={{ color: "var(--text-secondary)" }}
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
            Back
          </button>
          <div
            className="h-5 w-px"
            style={{ background: "var(--border)" }}
          />
          <span
            className="text-xl font-bold"
            style={{ fontFamily: "var(--font-syne)" }}
          >
            Checkout
          </span>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-6 py-12">
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-8">
          {/* Left: Product + details */}
          <div className="lg:col-span-3 flex flex-col gap-6 animate-fade-in-up">
            {/* Product card */}
            <div className="card p-6 flex gap-4">
              {reservation.product.imageUrl && (
                <img
                  src={reservation.product.imageUrl}
                  alt={reservation.product.name}
                  className="w-24 h-24 object-cover rounded-xl flex-shrink-0"
                />
              )}
              <div className="flex flex-col justify-center gap-1">
                <p
                  className="text-xs uppercase tracking-widest"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Reserved Item
                </p>
                <h2
                  className="text-lg font-bold"
                  style={{ fontFamily: "var(--font-syne)" }}
                >
                  {reservation.product.name}
                </h2>
                <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
                  {reservation.product.description}
                </p>
              </div>
            </div>

            {/* Reservation details */}
            <div className="card p-6">
              <h3
                className="text-sm font-semibold uppercase tracking-widest mb-4"
                style={{ color: "var(--text-secondary)" }}
              >
                Reservation Details
              </h3>
              <div className="flex flex-col gap-3">
                {[
                  { label: "Reservation ID", value: reservation.id.slice(0, 16) + "…" },
                  { label: "Warehouse", value: reservation.warehouseName },
                  { label: "Quantity", value: `${reservation.quantity} unit${reservation.quantity > 1 ? "s" : ""}` },
                  {
                    label: "Created",
                    value: new Date(reservation.createdAt).toLocaleString("en-IN"),
                  },
                  {
                    label: "Expires at",
                    value: new Date(reservation.expiresAt).toLocaleString("en-IN"),
                  },
                ].map(({ label, value }) => (
                  <div key={label} className="flex justify-between items-center py-2" style={{ borderBottom: "1px solid var(--border)" }}>
                    <span className="text-sm" style={{ color: "var(--text-secondary)" }}>
                      {label}
                    </span>
                    <span className="text-sm font-medium">{value}</span>
                  </div>
                ))}
                <div className="flex justify-between items-center py-2">
                  <span className="text-sm" style={{ color: "var(--text-secondary)" }}>
                    Status
                  </span>
                  <StatusBadge status={reservation.status} />
                </div>
              </div>
            </div>

            {/* Price summary */}
            <div className="card p-6">
              <h3
                className="text-sm font-semibold uppercase tracking-widest mb-4"
                style={{ color: "var(--text-secondary)" }}
              >
                Price Summary
              </h3>
              <div className="flex justify-between items-center mb-3">
                <span style={{ color: "var(--text-secondary)" }}>Unit price</span>
                <span>{formatPrice(reservation.product.price)}</span>
              </div>
              <div className="flex justify-between items-center mb-3">
                <span style={{ color: "var(--text-secondary)" }}>Quantity</span>
                <span>× {reservation.quantity}</span>
              </div>
              <div
                className="flex justify-between items-center pt-3 mt-1"
                style={{ borderTop: "1px solid var(--border)" }}
              >
                <span className="font-bold text-lg" style={{ fontFamily: "var(--font-syne)" }}>
                  Total
                </span>
                <span
                  className="font-bold text-xl"
                  style={{ color: "var(--accent-bright)", fontFamily: "var(--font-syne)" }}
                >
                  {formatPrice(reservation.product.price * reservation.quantity)}
                </span>
              </div>
            </div>
          </div>

          {/* Right: Timer + actions */}
          <div className="lg:col-span-2 flex flex-col gap-6 animate-fade-in-up" style={{ animationDelay: "120ms" }}>
            {/* Timer (only when pending) */}
            {isPending && (
              <CountdownTimer
                expiresAt={reservation.expiresAt}
                onExpire={handleExpire}
              />
            )}

            {/* Terminal states */}
            {isConfirmed && (
              <div
                className="p-6 rounded-2xl text-center flex flex-col gap-3"
                style={{
                  background: "var(--success-glow)",
                  border: "1px solid rgba(0,184,148,0.3)",
                }}
              >
                <div className="text-4xl">🎉</div>
                <p
                  className="text-lg font-bold"
                  style={{ color: "var(--success)", fontFamily: "var(--font-syne)" }}
                >
                  Order Confirmed!
                </p>
                <p className="text-sm" style={{ color: "var(--success)" }}>
                  Your purchase is complete. You'll receive a confirmation shortly.
                </p>
              </div>
            )}

            {isReleased && (
              <div
                className="p-6 rounded-2xl text-center flex flex-col gap-3"
                style={{
                  background: "var(--danger-glow)",
                  border: "1px solid rgba(225,112,85,0.3)",
                }}
              >
                <div className="text-4xl">⏰</div>
                <p
                  className="text-lg font-bold"
                  style={{ color: "var(--danger)", fontFamily: "var(--font-syne)" }}
                >
                  Reservation Ended
                </p>
                <p className="text-sm" style={{ color: "var(--danger)" }}>
                  This reservation has been released. The items are available again.
                </p>
              </div>
            )}

            {/* Action buttons */}
            <div className="flex flex-col gap-3">
              {isPending && (
                <>
                  <button
                    className="btn-primary w-full text-base py-4"
                    onClick={handleConfirm}
                    disabled={actionLoading !== null}
                  >
                    {actionLoading === "confirm" ? (
                      <span className="flex items-center justify-center gap-2">
                        <svg className="animate-spin h-5 w-5" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.4 0 0 5.4 0 12h4z" />
                        </svg>
                        Processing...
                      </span>
                    ) : (
                      "✓ Confirm Purchase"
                    )}
                  </button>
                  <button
                    className="btn-danger w-full text-base py-4"
                    onClick={handleRelease}
                    disabled={actionLoading !== null}
                  >
                    {actionLoading === "release" ? "Cancelling..." : "✕ Cancel Reservation"}
                  </button>
                </>
              )}

              {(isConfirmed || isReleased) && (
                <button
                  className="btn-primary w-full"
                  onClick={() => router.push("/")}
                >
                  ← Back to Products
                </button>
              )}
            </div>

            {/* Trust badges */}
            {isPending && (
              <div
                className="p-4 rounded-xl"
                style={{
                  background: "var(--bg-card)",
                  border: "1px solid var(--border)",
                }}
              >
                <p
                  className="text-xs font-semibold uppercase tracking-widest mb-3"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Guaranteed
                </p>
                <div className="flex flex-col gap-2">
                  {[
                    "Race-condition free hold",
                    "No double-selling",
                    "Instant release on cancel",
                  ].map((item) => (
                    <div key={item} className="flex items-center gap-2">
                      <div
                        className="w-4 h-4 rounded-full flex items-center justify-center flex-shrink-0"
                        style={{ background: "var(--success-glow)" }}
                      >
                        <svg className="w-2.5 h-2.5" style={{ color: "var(--success)" }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                        </svg>
                      </div>
                      <span className="text-xs" style={{ color: "var(--text-secondary)" }}>
                        {item}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
