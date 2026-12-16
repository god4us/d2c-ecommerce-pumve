import type { OrderStatus } from "@/types/order";

export interface OrderStatusBadgeProps {
  status: OrderStatus;
}

const STATUS_STYLE: Record<OrderStatus, { label: string; className: string }> = {
  PENDING_PAYMENT: {
    label: "PENDING_PAYMENT",
    className:
      "border-[var(--color-warning-fg)]/30 bg-[var(--color-warning-bg)] text-[var(--color-warning-fg)]",
  },
  PAID: {
    label: "PAID",
    className:
      "border-[var(--color-success-fg)]/30 bg-[var(--color-success-bg)] text-[var(--color-success-fg)]",
  },
  PACKED: {
    label: "PACKED",
    className:
      "border-[var(--color-info-fg)]/30 bg-[var(--color-info-bg)] text-[var(--color-info-fg)]",
  },
  SHIPPED: {
    label: "SHIPPED",
    className:
      "border-[var(--color-info-fg)]/30 bg-[var(--color-info-bg)] text-[var(--color-info-fg)]",
  },
  DELIVERED: {
    label: "DELIVERED",
    className:
      "border-[var(--color-success-fg)]/30 bg-[var(--color-success-bg)] text-[var(--color-success-fg)]",
  },
  CANCELLED: {
    label: "CANCELLED",
    className:
      "border-[var(--color-danger-fg)]/30 bg-[var(--color-danger-bg)] text-[var(--color-danger-fg)]",
  },
};

export function OrderStatusBadge({ status }: OrderStatusBadgeProps) {
  const cfg = STATUS_STYLE[status] || STATUS_STYLE.PENDING_PAYMENT;
  return (
    <span
      className={`inline-flex items-center rounded-[2px] border px-2.5 py-1 font-mono text-xs font-semibold uppercase tracking-[0.04em] ${cfg.className}`}
    >
      {cfg.label}
    </span>
  );
}
