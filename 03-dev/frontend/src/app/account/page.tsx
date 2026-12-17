"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { AccountShell } from "@/components/account/AccountShell";
import { OrderStatusBadge } from "@/components/order/OrderStatusBadge";
import { Button } from "@/components/ui/Button";
import { useOverlay } from "@/contexts/OverlayContext";
import { formatDateWIB, formatIDR } from "@/lib/format";
import { orderService } from "@/services/orderService";
import type { Order, OrderStatus } from "@/types/order";

const STATUS_FILTERS: (OrderStatus | "ALL")[] = [
  "ALL",
  "PENDING_PAYMENT",
  "PAID",
  "PACKED",
  "SHIPPED",
  "DELIVERED",
  "CANCELLED",
];

export default function AccountOrdersPage() {
  const { openOverlay } = useOverlay();
  const [orders, setOrders] = useState<Order[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<OrderStatus | "ALL">("ALL");
  const [searchCode, setSearchCode] = useState("");

  const loadOrders = useCallback(async () => {
    setIsLoading(true);
    try {
      const list = await orderService.listOrders();
      setOrders(list);
    } catch {
      setOrders([]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadOrders();
    }, 0);
    return () => clearTimeout(t);
  }, [loadOrders]);

  useEffect(() => {
    const onUpdated = () => void loadOrders();
    window.addEventListener("pumve:order-updated", onUpdated);
    return () => window.removeEventListener("pumve:order-updated", onUpdated);
  }, [loadOrders]);

  const filtered = orders.filter((o) => {
    if (statusFilter !== "ALL" && o.status !== statusFilter) return false;
    if (searchCode.trim()) {
      const q = searchCode.trim().toLowerCase();
      const matchCode = o.orderCode.toLowerCase().includes(q);
      const matchProduct = o.items.some((item) => item.productName.toLowerCase().includes(q));
      return matchCode || matchProduct;
    }
    return true;
  });

  return (
    <AccountShell activeTab="orders">
      <div className="flex flex-col gap-5">
        {/* Filters & Search */}
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {STATUS_FILTERS.map((st) => {
              const active = statusFilter === st;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`h-9 shrink-0 rounded-[2px] border px-3 font-mono text-xs font-semibold uppercase cursor-pointer ${
                    active
                      ? "border-[var(--color-border-strong)] bg-[var(--color-ink)] text-[var(--color-inverse)]"
                      : "border-[var(--color-hairline)] bg-[var(--color-surface)] text-[var(--color-ink-secondary)]"
                  }`}
                >
                  {st === "ALL" ? "SEMUA" : st}
                </button>
              );
            })}
          </div>

          <div className="relative w-full md:w-64">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--color-ink-muted)]"
              strokeWidth={1.5}
            />
            <input
              type="search"
              value={searchCode}
              onChange={(e) => setSearchCode(e.target.value)}
              placeholder="Cari nomor pesanan atau nama produk..."
              className="h-10 w-full rounded-[4px] border border-[var(--color-control-border)] bg-[var(--color-surface)] pl-9 pr-3 text-xs text-[var(--color-ink)]"
            />
          </div>
        </div>

        {/* Orders List */}
        {isLoading ? (
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div key={idx} className="h-28 animate-pulse bg-[var(--color-surface-muted)]" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="border border-[var(--color-hairline)] bg-[var(--color-surface)] p-10 text-center">
            <p className="text-sm font-semibold text-[var(--color-ink)]">
              Belum ada pesanan yang cocok dengan filter ini.
            </p>
            <Link href="/catalog" className="mt-4 inline-block">
              <Button variant="primary" size="compact">
                MULAI BELANJA
              </Button>
            </Link>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {filtered.map((order) => (
              <article
                key={order.id}
                className="border border-[var(--color-hairline)] bg-[var(--color-surface)] p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-hairline)] pb-3">
                  <div>
                    <Link
                      href={`/orders/${encodeURIComponent(order.orderCode)}`}
                      className="font-mono text-sm font-bold text-[var(--color-ink)] hover:underline tabular-nums"
                    >
                      #{order.orderCode}
                    </Link>
                    <p className="mt-0.5 font-mono text-xs text-[var(--color-ink-muted)]">
                      {formatDateWIB(order.createdAt)} • {order.items.length} item
                    </p>
                  </div>
                  <OrderStatusBadge status={order.status} />
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
                  <div className="text-xs text-[var(--color-ink-secondary)]">
                    <p className="font-medium text-[var(--color-ink)]">
                      {order.items[0]?.productName}
                      {order.items.length > 1 ? ` +${order.items.length - 1} lainnya` : ""}
                    </p>
                    <p className="mt-1 font-mono tabular-nums">
                      Total:{" "}
                      <strong className="text-[var(--color-ink)]">
                        {formatIDR(order.totalAmount)}
                      </strong>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {order.status === "PENDING_PAYMENT" ? (
                      <>
                        <Button
                          type="button"
                          variant="primary"
                          size="compact"
                          onClick={() =>
                            openOverlay("OV06", {
                              order,
                              onPaid: () => void loadOrders(),
                            })
                          }
                        >
                          BAYAR SEKARANG
                        </Button>
                        <Button
                          type="button"
                          variant="danger"
                          size="compact"
                          onClick={() =>
                            openOverlay("OV05", {
                              orderCode: order.orderCode,
                              promoApplied: order.promoApplied,
                              onCancelled: () => void loadOrders(),
                            })
                          }
                        >
                          BATALKAN
                        </Button>
                      </>
                    ) : null}
                    <Link href={`/orders/${encodeURIComponent(order.orderCode)}`}>
                      <Button variant="outline" size="compact">
                        DETAIL PESANAN
                      </Button>
                    </Link>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </AccountShell>
  );
}
