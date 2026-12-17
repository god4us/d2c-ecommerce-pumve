"use client";

import { Check, Circle } from "lucide-react";
import { evaluatePassword } from "@/lib/validation";

export function PasswordRequirements({ password }: { password: string }) {
  const checks = evaluatePassword(password);
  const rules = [
    { label: "Minimal 8 karakter", met: checks.minLength },
    { label: "Mengandung huruf", met: checks.hasLetter },
    { label: "Mengandung angka", met: checks.hasDigit },
  ];

  const barCount = password.length === 0 ? 0 : checks.strengthScore;

  return (
    <div className="mt-2 flex flex-col gap-2 border border-[var(--color-hairline)] bg-[var(--color-surface-muted)] p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-xs uppercase text-[var(--color-ink-muted)]">
          KEKUATAN KATA SANDI
        </span>
        <span className="font-mono text-xs font-semibold uppercase text-[var(--color-ink)]">
          {password.length === 0 ? "-" : checks.strengthLabel}
        </span>
      </div>
      <div className="grid grid-cols-3 gap-1.5" aria-hidden="true">
        {[1, 2, 3].map((idx) => (
          <div
            key={idx}
            className={`h-1.5 transition-colors ${
              idx <= barCount ? "bg-[var(--color-ink)]" : "bg-[var(--color-hairline)]"
            }`}
          />
        ))}
      </div>
      <ul className="mt-0.5 flex flex-col gap-1">
        {rules.map((r) => (
          <li
            key={r.label}
            className={`flex items-center gap-1.5 text-xs ${
              r.met ? "font-medium text-[var(--color-ink)]" : "text-[var(--color-ink-muted)]"
            }`}
          >
            {r.met ? (
              <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
            ) : (
              <Circle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
            )}
            <span>{r.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
