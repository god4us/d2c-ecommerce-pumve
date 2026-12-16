"use client";

import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useOverlay } from "@/contexts/OverlayContext";
import type { SizeChartRow, SizeChartTemplate } from "@/types/catalog";

const DEFAULT_SIZE_CHART: SizeChartRow[] = [
  { size: "S", chestWidthCm: 56, bodyLengthCm: 68, sleeveOrInseamCm: 22 },
  { size: "M", chestWidthCm: 59, bodyLengthCm: 71, sleeveOrInseamCm: 23 },
  { size: "L", chestWidthCm: 62, bodyLengthCm: 74, sleeveOrInseamCm: 24 },
  { size: "XL", chestWidthCm: 65, bodyLengthCm: 77, sleeveOrInseamCm: 25 },
];

export function SizeChartModal() {
  const { activeOverlay, payload, closeOverlay } = useOverlay();
  const isOpen = activeOverlay === "OV03";

  const productName =
    typeof payload?.productName === "string" ? payload.productName : "Artikel PUMVE";
  const categorySlug =
    typeof payload?.categorySlug === "string" ? payload.categorySlug : "baju";
  const template =
    (payload?.sizeChartTemplate as SizeChartTemplate | null | undefined) ?? null;

  const hasTemplate =
    Boolean(template) &&
    Array.isArray(template?.columns) &&
    template.columns.length > 0 &&
    Array.isArray(template?.rows) &&
    template.rows.length > 0;

  const fallbackRows =
    Array.isArray(payload?.sizeChart) && payload.sizeChart.length > 0
      ? (payload.sizeChart as SizeChartRow[])
      : DEFAULT_SIZE_CHART;

  const isPants = categorySlug === "celana";

  return (
    <Modal
      isOpen={isOpen}
      onClose={closeOverlay}
      title={hasTemplate ? `PANDUAN UKURAN — ${template!.name.toUpperCase()}` : "PANDUAN UKURAN (CM)"}
      subtitle={productName}
      maxWidthClass="max-w-lg"
    >
      <div className="flex flex-col gap-4">
        <div className="overflow-x-auto border border-[var(--color-hairline)]">
          {hasTemplate ? (
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--color-hairline)] bg-[var(--color-surface-muted)] font-mono uppercase text-[var(--color-ink-muted)]">
                  {template!.columns.map((col, idx) => (
                    <th key={`${col}-${idx}`} className="px-3.5 py-2.5">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-hairline)] tabular-nums">
                {template!.rows.map((row, rIdx) => (
                  <tr key={rIdx} className="bg-[var(--color-surface)]">
                    {template!.columns.map((_, cIdx) => (
                      <td
                        key={cIdx}
                        className={`px-3.5 py-2.5 ${
                          cIdx === 0
                            ? "font-mono font-semibold text-[var(--color-ink)]"
                            : "text-[var(--color-ink)]"
                        }`}
                      >
                        {row[cIdx] ?? "-"}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--color-hairline)] bg-[var(--color-surface-muted)] font-mono uppercase text-[var(--color-ink-muted)]">
                  <th className="px-3.5 py-2.5">UKURAN</th>
                  <th className="px-3.5 py-2.5">{isPants ? "LEBAR PINGGANG" : "LEBAR DADA"}</th>
                  <th className="px-3.5 py-2.5">{isPants ? "PANJANG LUAR" : "PANJANG BADAN"}</th>
                  <th className="px-3.5 py-2.5">{isPants ? "INSEAM" : "LENGAN"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-hairline)] tabular-nums">
                {fallbackRows.map((row) => (
                  <tr key={row.size} className="bg-[var(--color-surface)]">
                    <td className="px-3.5 py-2.5 font-mono font-semibold text-[var(--color-ink)]">
                      {row.size}
                    </td>
                    <td className="px-3.5 py-2.5 text-[var(--color-ink)]">{row.chestWidthCm} cm</td>
                    <td className="px-3.5 py-2.5 text-[var(--color-ink)]">{row.bodyLengthCm} cm</td>
                    <td className="px-3.5 py-2.5 text-[var(--color-ink)]">
                      {row.sleeveOrInseamCm} cm
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <p className="text-xs text-[var(--color-ink-muted)]">
          {hasTemplate && template?.notes
            ? template.notes
            : "Toleransi ukuran produksi garmen ±1–2 cm. Butuh konsultasi ukuran? Hubungi layanan pelanggan PUMVE."}
        </p>

        <Button variant="primary" fullWidth onClick={closeOverlay}>
          TUTUP PANDUAN UKURAN
        </Button>
      </div>
    </Modal>
  );
}
