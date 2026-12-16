"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { PackageCheck, Truck } from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import { OrderStatusBadge } from "@/components/order/OrderStatusBadge";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/contexts/AuthContext";
import { useOverlay } from "@/contexts/OverlayContext";
import { formatDateWIB, formatIDR } from "@/lib/format";
import { adminService } from "@/services/adminService";
import type { Order, OrderStatus } from "@/types/order";

const TABS: (OrderStatus | "ALL")[] = [
  "ALL",
  "PENDING_PAYMENT",
  "PAID",
  "PACKED",
  "SHIPPED",
  "DELIVERED",
  "CANCELLED",
];

export default function AdminOrdersPage() {
  const { isAdmin } = useAuth();
  const { openOverlay } = useOverlay();

  const [orders, setOrders] = useState<Order[]>([]);
  const [statusFilter, setStatusFilter] = useState<OrderStatus | "ALL">("ALL");
  const [isLoading, setIsLoading] = useState(true);
  const [busyCode, setBusyCode] = useState<string | null>(null);
  const [error, setError] = useState("");

  const loadOrders = useCallback(async () => {
    if (!isAdmin) return;
    setIsLoading(true);
    setError("");
    try {
      const list = await adminService.listOrders();
      setOrders(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat daftar pesanan.");
    } finally {
      setIsLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadOrders();
    }, 0);
    return () => clearTimeout(t);
  }, [loadOrders]);

  useEffect(() => {
    const onUpdated = () => void loadOrders();
    window.addEventListener("pumve:admin-order-updated", onUpdated);
    return () => window.removeEventListener("pumve:admin-order-updated", onUpdated);
  }, [loadOrders]);

  const handleQuickTransition = async (orderCode: string, status: OrderStatus) => {
    setBusyCode(orderCode);
    setError("");
    try {
      await adminService.updateOrderStatus(orderCode, { status });
      await loadOrders();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mengubah status pesanan.");
    } finally {
      setBusyCode(null);
    }
  };

  const filtered = orders.filter((o) => (statusFilter === "ALL" ? true : o.status === statusFilter));

  return (
    <AdminShell activeSection="orders">
      <div className="flex flex-col gap-6">
        <div className="border-b border-[var(--color-hairline)] pb-4">
          <p className="font-mono text-xs uppercase tracking-[0.06em] text-[var(--color-ink-muted)]">
            PEMENUHAN PESANAN &amp; RESI PENGIRIMAN
          </p>
          <h1 className="font-display-section mt-1 text-[var(--color-ink)]">
            PESANAN &amp; PENGIRIMAN
          </h1>
        </div>

        {/* Status Filter Tabs */}
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {TABS.map((tab) => {
            const active = statusFilter === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`h-9 shrink-0 rounded-[2px] border px-3 font-mono text-xs font-semibold uppercase cursor-pointer ${
                  active
                    ? "border-[var(--color-border-strong)] bg-[var(--color-ink)] text-[var(--color-inverse)]"
                    : "border-[var(--color-hairline)] bg-[var(--color-surface)] text-[var(--color-ink-secondary)]"
                }`}
              >
                {tab === "ALL" ? `SEMUA (${orders.length})` : tab}
              </button>
            );
          })}
        </div>

        {error ? (
          <div
            role="alert"
            className="border border-[var(--color-danger-fg)]/30 bg-[var(--color-danger-bg)] p-4 text-xs font-medium text-[var(--color-danger-fg)]"
          >
            {error}
          </div>
        ) : null}

        {isLoading ? (
          <div className="h-64 animate-pulse bg-[var(--color-surface)]" />
        ) : filtered.length === 0 ? (
          <div className="border border-[var(--color-hairline)] bg-[var(--color-surface)] p-10 text-center">
            <p className="text-sm font-semibold text-[var(--color-ink)]">
              Tidak ada pesanan dengan status {statusFilter}.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto border border-[var(--color-hairline)] bg-[var(--color-surface)]">
            <table className="w-full min-w-[820px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--color-hairline)] bg-[var(--color-surface-muted)] font-mono uppercase text-[var(--color-ink-muted)]">
                  <th className="px-4 py-3">ORDER CODE</th>
                  <th className="px-3 py-3">PEMBELI</th>
                  <th className="px-3 py-3">TOTAL</th>
                  <th className="px-3 py-3">KURIR &amp; RESI</th>
                  <th className="px-3 py-3">STATUS</th>
                  <th className="px-4 py-3 text-right">AKSI FULFILLMENT</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-hairline)]">
                {filtered.map((order) => (
                  <tr key={order.id} className="hover:bg-[var(--color-surface-muted)]/50">
                    <td className="px-4 py-3.5">
                      <Link
                        href={`/orders/${encodeURIComponent(order.orderCode)}`}
                        className="font-mono font-bold text-[var(--color-ink)] hover:underline tabular-nums"
                      >
                        #{order.orderCode}
                      </Link>
                      <p className="mt-0.5 font-mono text-[var(--color-ink-muted)]">
                        {formatDateWIB(order.createdAt)}
                      </p>
                    </td>
                    <td className="px-3 py-3.5">
                      <p className="font-semibold text-[var(--color-ink)]">{order.customerName}</p>
                      <p className="font-mono text-[var(--color-ink-muted)]">{order.customerEmail}</p>
                    </td>
                    <td className="px-3 py-3.5 font-semibold text-[var(--color-ink)] tabular-nums">
                      {formatIDR(order.totalAmount)}
                    </td>
                    <td className="px-3 py-3.5 font-mono">
                      <p className="uppercase text-[var(--color-ink)]">
                        {order.courierCompany} ({order.courierService})
                      </p>
                      <p className="text-[var(--color-ink-muted)]">
                        {order.trackingNumber || "Belum ada resi"}
                      </p>
                    </td>
                    <td className="px-3 py-3.5">
                      <OrderStatusBadge status={order.status} />
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap justify-end gap-2">
                        {order.status === "PAID" ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="compact"
                            isLoading={busyCode === order.orderCode}
                            onClick={() => void handleQuickTransition(order.orderCode, "PACKED")}
                          >
                            <PackageCheck className="h-3.5 w-3.5" strokeWidth={1.5} />
                            <span>Tandai PACKED</span>
                          </Button>
                        ) : null}

                        {order.status === "PAID" || order.status === "PACKED" ? (
                          <Button
                            type="button"
                            variant="primary"
                            size="compact"
                            onClick={() =>
                              openOverlay("OV09", {
                                order,
                                targetStatus: "SHIPPED",
                              })
                            }
                          >
                            <Truck className="h-3.5 w-3.5" strokeWidth={1.5} />
                            <span>Input Resi / SHIPPED</span>
                          </Button>
                        ) : null}

                        {order.status === "SHIPPED" ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="compact"
                            isLoading={busyCode === order.orderCode}
                            onClick={() => void handleQuickTransition(order.orderCode, "DELIVERED")}
                          >
                            <span>Tandai DELIVERED</span>
                          </Button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </AdminShell>
  );
}
