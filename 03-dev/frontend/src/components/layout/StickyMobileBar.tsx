import type { ReactNode } from "react";

export interface StickyMobileBarProps {
  children: ReactNode;
  className?: string;
}

export function StickyMobileBar({ children, className = "" }: StickyMobileBarProps) {
  return (
    <div
      className={`fixed bottom-0 left-0 right-0 z-30 border-t border-[var(--color-hairline)] bg-[var(--color-surface)] px-4 py-3 pb-[max(12px,env(safe-area-inset-bottom))] md:hidden ${className}`.trim()}
    >
      {children}
    </div>
  );
}
