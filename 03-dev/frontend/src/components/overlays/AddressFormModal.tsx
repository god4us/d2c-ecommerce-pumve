"use client";

import { useState, type FormEvent } from "react";
import { BiteshipAreaAutocomplete } from "@/components/ui/BiteshipAreaAutocomplete";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useOverlay } from "@/contexts/OverlayContext";
import { addressService } from "@/services/addressService";
import type { AddressInput, BiteshipArea, UserAddress } from "@/types/address";
import { ApiError, getFieldError, type FieldErrors } from "@/types/api";

const EMPTY_FORM: AddressInput = {
  recipientName: "",
  phone: "",
  provinceName: "",
  cityName: "",
  districtName: "",
  postalCode: "",
  biteshipAreaId: "",
  addressDetail: "",
  isPrimary: false,
};

function AddressFormContent({
  editingAddress,
  onSaved,
  onClose,
}: {
  editingAddress?: UserAddress;
  onSaved?: (address: UserAddress) => void;
  onClose: () => void;
}) {
  const [form, setForm] = useState<AddressInput>(() =>
    editingAddress
      ? {
          recipientName: editingAddress.recipientName,
          phone: editingAddress.phone,
          provinceName: editingAddress.provinceName,
          cityName: editingAddress.cityName,
          districtName: editingAddress.districtName,
          postalCode: editingAddress.postalCode,
          biteshipAreaId: editingAddress.biteshipAreaId,
          addressDetail: editingAddress.addressDetail,
          isPrimary: editingAddress.isPrimary,
        }
      : EMPTY_FORM
  );
  const [areaDisplay, setAreaDisplay] = useState(() =>
    editingAddress
      ? `${editingAddress.districtName}, ${editingAddress.cityName}, ${editingAddress.provinceName} ${editingAddress.postalCode}`
      : ""
  );
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSelectArea = (area: BiteshipArea) => {
    setAreaDisplay(area.name);
    setForm((prev) => ({
      ...prev,
      biteshipAreaId: area.id,
      provinceName: area.provinceName,
      cityName: area.cityName,
      districtName: area.districtName,
      postalCode: area.postalCode,
    }));
    setFieldErrors((prev) => {
      const next = { ...prev };
      delete next.biteshipAreaId;
      delete next.postalCode;
      return next;
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFieldErrors({});
    setSubmitError("");
    setIsSubmitting(true);

    try {
      const saved = editingAddress
        ? await addressService.updateAddress(editingAddress.id, form)
        : await addressService.createAddress(form);
      onSaved?.(saved);
      window.dispatchEvent(new CustomEvent("pumve:address-saved", { detail: saved }));
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setFieldErrors(err.errors ?? {});
        setSubmitError(err.message);
      } else {
        setSubmitError("Gagal menyimpan alamat. Silakan periksa kembali isian Anda.");
      }
    } finally {
      setIsSubmitting(false);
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

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input
          label="Nama Penerima"
          value={form.recipientName}
          onChange={(e) => setForm((p) => ({ ...p, recipientName: e.target.value }))}
          placeholder="cth: Rifky Firdaus"
          error={getFieldError(fieldErrors, "recipientName")}
        />
        <Input
          label="No. WhatsApp / Telepon"
          type="tel"
          value={form.phone}
          onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
          placeholder="081234567890"
          error={getFieldError(fieldErrors, "phone")}
        />
      </div>

      <BiteshipAreaAutocomplete
        valueText={areaDisplay}
        error={getFieldError(fieldErrors, "biteshipAreaId")}
        onSelect={handleSelectArea}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input
          label="Kota / Kecamatan Terpilih"
          value={form.districtName ? `${form.districtName}, ${form.cityName}` : ""}
          readOnly
          placeholder="Otomatis dari Biteship"
        />
        <Input
          label="Kode Pos (5 Digit)"
          value={form.postalCode}
          onChange={(e) => setForm((p) => ({ ...p, postalCode: e.target.value }))}
          placeholder="12190"
          maxLength={5}
          error={getFieldError(fieldErrors, "postalCode")}
          className="tabular-nums"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="address-detail-input"
          className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--color-ink)]"
        >
          Alamat Lengkap (Jalan, Nomor Rumah, Patokan)
        </label>
        <textarea
          id="address-detail-input"
          rows={3}
          value={form.addressDetail}
          onChange={(e) => setForm((p) => ({ ...p, addressDetail: e.target.value }))}
          placeholder="Jl. Kemang Raya No. 42, Kel. Bangka..."
          className={`w-full rounded-[4px] border bg-[var(--color-surface)] px-3.5 py-2.5 text-sm text-[var(--color-ink)] placeholder:text-[var(--color-ink-muted)] focus:outline-none ${
            fieldErrors.addressDetail
              ? "border-[var(--color-danger-fg)]"
              : "border-[var(--color-control-border)] focus:border-[var(--color-border-strong)]"
          }`}
        />
        {fieldErrors.addressDetail ? (
          <p role="alert" className="text-xs font-medium text-[var(--color-danger-fg)]">
            {fieldErrors.addressDetail}
          </p>
        ) : null}
      </div>

      <label className="flex items-center gap-2.5 text-sm text-[var(--color-ink)] cursor-pointer">
        <input
          type="checkbox"
          checked={Boolean(form.isPrimary)}
          onChange={(e) => setForm((p) => ({ ...p, isPrimary: e.target.checked }))}
          className="h-4 w-4 accent-[var(--color-ink)]"
        />
        <span>Jadikan Alamat Utama pengiriman</span>
      </label>

      <div className="mt-2 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
          BATAL
        </Button>
        <Button type="submit" variant="primary" isLoading={isSubmitting}>
          SIMPAN ALAMAT
        </Button>
      </div>
    </form>
  );
}

export function AddressFormModal() {
  const { activeOverlay, payload, closeOverlay } = useOverlay();
  const isOpen = activeOverlay === "OV04";

  const editingAddress = (payload?.address as UserAddress | undefined) ?? undefined;
  const onSaved = payload?.onSaved as ((address: UserAddress) => void) | undefined;

  return (
    <Modal
      isOpen={isOpen}
      onClose={closeOverlay}
      title={editingAddress ? "UBAH ALAMAT PENGIRIMAN" : "TAMBAH ALAMAT BITESHIP"}
      subtitle="Pilih area kecamatan Biteship untuk akurasi tarif ongkos kirim real-time."
      maxWidthClass="max-w-lg"
    >
      {isOpen ? (
        <AddressFormContent
          key={editingAddress?.id ?? "new-address"}
          editingAddress={editingAddress}
          onSaved={onSaved}
          onClose={closeOverlay}
        />
      ) : null}
    </Modal>
  );
}
