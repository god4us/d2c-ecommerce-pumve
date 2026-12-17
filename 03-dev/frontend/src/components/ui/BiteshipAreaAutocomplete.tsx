"use client";

import { useEffect, useState } from "react";
import { MapPin, Search } from "lucide-react";
import { addressService } from "@/services/addressService";
import type { BiteshipArea } from "@/types/address";

export interface BiteshipAreaAutocompleteProps {
  label?: string;
  valueText?: string;
  error?: string;
  onSelect: (area: BiteshipArea) => void;
}

export function BiteshipAreaAutocomplete({
  label = "Kecamatan / Kota / Kode Pos",
  valueText = "",
  error,
  onSelect,
}: BiteshipAreaAutocompleteProps) {
  const [query, setQuery] = useState(valueText);
  const [areas, setAreas] = useState<BiteshipArea[]>([]);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      void addressService.searchAreas(query).then((res) => {
        if (active) setAreas(res);
      });
    }, 150);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query]);

  return (
    <div className="relative flex flex-col gap-1.5 w-full">
      <label className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--color-ink)]">
        {label}
      </label>
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--color-ink-muted)]"
          strokeWidth={1.5}
          aria-hidden="true"
        />
        <input
          type="text"
          value={query}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setIsOpen(true);
          }}
          placeholder="Ketik nama kecamatan, kota, atau kode pos..."
          aria-invalid={Boolean(error)}
          className={`h-11 w-full rounded-[4px] border bg-[var(--color-surface)] pl-10 pr-3.5 text-sm text-[var(--color-ink)] placeholder:text-[var(--color-ink-muted)] focus:outline-none ${
            error
              ? "border-[var(--color-danger-fg)]"
              : "border-[var(--color-control-border)] focus:border-[var(--color-border-strong)]"
          }`}
        />
      </div>
      {error ? (
        <p role="alert" className="text-xs font-medium text-[var(--color-danger-fg)]">
          {error}
        </p>
      ) : null}

      {isOpen && areas.length > 0 ? (
        <ul
          role="listbox"
          className="absolute left-0 right-0 top-[72px] z-30 max-h-56 overflow-y-auto rounded-[4px] border border-[var(--color-border-strong)] bg-[var(--color-surface)] shadow-[var(--shadow-card)]"
        >
          {areas.map((area) => (
            <li key={area.id}>
              <button
                type="button"
                onClick={() => {
                  setQuery(area.name);
                  setIsOpen(false);
                  onSelect(area);
                }}
                className="flex w-full items-start gap-2.5 border-b border-[var(--color-hairline)] px-3.5 py-2.5 text-left text-sm text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)] last:border-b-0 cursor-pointer"
              >
                <MapPin
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-ink-muted)]"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="font-medium text-[var(--color-ink)]">{area.name}</p>
                  <p className="font-mono text-xs text-[var(--color-ink-muted)] tabular-nums">
                    {area.cityName}, {area.provinceName} • {area.postalCode}
                  </p>
                </div>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
