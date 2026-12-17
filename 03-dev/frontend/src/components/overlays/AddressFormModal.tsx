"use client";

import { useState, type FormEvent } from "react";
import { BiteshipAreaAutocomplete } from "@/components/ui/BiteshipAreaAutocomplete";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useOverlay } from "@/contexts/OverlayContext";
import {
  isValidAddressDetail,
  isValidIndonesianPhone,
  isValidPostalCode,
  sanitizePhoneInput,
  validatePersonName,
} from "@/lib/validation";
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

    const localErrors: FieldErrors = {};
    const nameErr = validatePersonName(form.recipientName, "Nama penerima");
    if (nameErr) localErrors.recipientName = nameErr;
    if (!isValidIndonesianPhone(form.phone)) {
      localErrors.phone =
        "Nomor HP penerima harus nomor Indonesia yang valid (10–15 digit, diawali 08, 628, atau +628).";
    }
    if (!form.biteshipAreaId.trim()) {
      localErrors.biteshipAreaId = "Pilih kecamatan / kota tujuan dari daftar.";
    }
    if (!isValidPostalCode(form.postalCode)) {
      localErrors.postalCode = "Kode pos wajib tepat 5 digit angka.";
    }
    if (!isValidAddressDetail(form.addressDetail)) {
      localErrors.addressDetail = "Alamat detail harus terdiri dari 10–300 karakter.";
    }
    if (Object.keys(localErrors).length > 0) {
      setFieldErrors(localErrors);
      return;
    }

    setIsSubmitting(true);

    try {
      const payloadToSave: AddressInput = {
        ...form,
        recipientName: form.recipientName.trim(),
        phone: sanitizePhoneInput(form.phone),
        postalCode: form.postalCode.trim(),
        addressDetail: form.addressDetail.trim(),
      };
      const saved = editingAddress
        ? await addressService.updateAddress(editingAddress.id, payloadToSave)
        : await addressService.createAddress(payloadToSave);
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
          maxLength={100}
          onChange={(e) => setForm((p) => ({ ...p, recipientName: e.target.value }))}
          placeholder="Nama lengkap penerima"
          error={getFieldError(fieldErrors, "recipientName")}
        />
        <Input
          label="No. WhatsApp / Telepon"
          type="tel"
          inputMode="tel"
          maxLength={15}
          value={form.phone}
          onChange={(e) => setForm((p) => ({ ...p, phone: sanitizePhoneInput(e.target.value) }))}
          placeholder="08xxxxxxxxxx"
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
          placeholder="Terisi otomatis setelah memilih area"
        />
        <Input
          label="Kode Pos (5 Digit)"
          inputMode="numeric"
          value={form.postalCode}
          onChange={(e) =>
            setForm((p) => ({
              ...p,
              postalCode: e.target.value.replace(/[^0-9]/g, "").slice(0, 5),
            }))
          }
          placeholder="5 digit kode pos"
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
          maxLength={300}
          value={form.addressDetail}
          onChange={(e) => setForm((p) => ({ ...p, addressDetail: e.target.value }))}
          placeholder="Nama jalan, nomor rumah, blok, atau patokan..."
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
      title={editingAddress ? "UBAH ALAMAT PENGIRIMAN" : "TAMBAH ALAMAT PENGIRIMAN"}
      subtitle="Pilih kecamatan tujuan untuk perhitungan tarif ongkos kirim otomatis."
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
