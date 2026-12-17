"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useOverlay } from "@/contexts/OverlayContext";
import { adminService } from "@/services/adminService";
import { ApiError, getFieldError } from "@/types/api";
import type { Order, OrderStatus } from "@/types/order";

function AdminOrderResiForm({
  order,
  initialTargetStatus,
  onUpdated,
  onClose,
}: {
  order: Order;
  initialTargetStatus?: OrderStatus;
  onUpdated?: (updated: Order) => void;
  onClose: () => void;
}) {
  const [status, setStatus] = useState<OrderStatus>(
    () => initialTargetStatus ?? (order.status === "PAID" ? "PACKED" : "SHIPPED")
  );
  const [courierCompany, setCourierCompany] = useState(() => order.courierCompany || "jne");
  const [trackingNumber, setTrackingNumber] = useState(() => order.trackingNumber || "");
  const [trackingError, setTrackingError] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setTrackingError("");
    setSubmitError("");

    if (status === "SHIPPED" && !trackingNumber.trim()) {
      setTrackingError("Nomor resi wajib diisi sebelum mengubah status ke SHIPPED.");
      return;
    }

    setIsSaving(true);
    try {
      const updated = await adminService.updateOrderStatus(order.orderCode, {
        status,
        courierCompany,
        trackingNumber: trackingNumber.trim() || undefined,
      });
      onUpdated?.(updated);
      window.dispatchEvent(new CustomEvent("pumve:admin-order-updated", { detail: updated }));
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        const resiErr = getFieldError(err.errors, "trackingNumber");
        if (resiErr) setTrackingError(resiErr);
        setSubmitError(err.message);
      } else {
        setSubmitError("Gagal memperbarui status pesanan.");
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4">
      {submitError ? (
        <div
          role="alert"
          className="border border-[var(--color-danger-fg)]/30 bg-[var(--color-danger-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--color-danger-fg)]"
        >
          {submitError}
        </div>
      ) : null}

      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="admin-order-status-select"
          className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--color-ink)]"
        >
          Status Target Fulfillment
        </label>
        <select
          id="admin-order-status-select"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as OrderStatus);
            setTrackingError("");
          }}
          className="h-11 rounded-[4px] border border-[var(--color-control-border)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-ink)]"
        >
          <option value="PACKED">PACKED (Sedang Dikemas)</option>
          <option value="SHIPPED">SHIPPED (Dikirim — Wajib Resi)</option>
          <option value="DELIVERED">DELIVERED (Tiba di Tujuan)</option>
        </select>
      </div>

      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="admin-order-courier-select"
          className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--color-ink)]"
        >
          Kurir Pengiriman (Biteship)
        </label>
        <select
          id="admin-order-courier-select"
          value={courierCompany}
          onChange={(e) => setCourierCompany(e.target.value)}
          className="h-11 rounded-[4px] border border-[var(--color-control-border)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-ink)]"
        >
          <option value="jne">JNE</option>
          <option value="sicepat">SiCepat</option>
          <option value="jnt">J&amp;T Express</option>
          <option value="anteraja">Anteraja</option>
        </select>
      </div>

      <Input
        label={`Nomor Resi ${status === "SHIPPED" ? "(Wajib)" : "(Opsional)"}`}
        value={trackingNumber}
        onChange={(e) => {
          setTrackingNumber(e.target.value);
          if (trackingError) setTrackingError("");
        }}
        placeholder="Nomor resi pengiriman kurir"
        error={trackingError}
        className="font-mono uppercase"
      />

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={onClose} disabled={isSaving}>
          BATAL
        </Button>
        <Button type="submit" variant="primary" isLoading={isSaving}>
          SIMPAN STATUS
        </Button>
      </div>
    </form>
  );
}

export function AdminOrderResiModal() {
  const { activeOverlay, payload, closeOverlay } = useOverlay();
  const isOpen = activeOverlay === "OV09";

  const order = (payload?.order as Order | undefined) ?? undefined;
  const initialTargetStatus = (payload?.targetStatus as OrderStatus | undefined) ?? undefined;
  const onUpdated = payload?.onUpdated as ((updated: Order) => void) | undefined;

  if (!order) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={closeOverlay}
      title="UPDATE STATUS & INPUT RESI PENGIRIMAN"
      subtitle={`Pesanan #${order.orderCode} • Status Saat Ini: ${order.status}`}
      maxWidthClass="max-w-md"
    >
      {isOpen ? (
        <AdminOrderResiForm
          key={`${order.orderCode}-${initialTargetStatus ?? "default"}`}
          order={order}
          initialTargetStatus={initialTargetStatus}
          onUpdated={onUpdated}
          onClose={closeOverlay}
        />
      ) : null}
    </Modal>
  );
}
