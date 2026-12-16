"use client";

import { useCallback, useEffect, useState } from "react";
import { Search } from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import { useAuth } from "@/contexts/AuthContext";
import { formatDateWIB, formatIDR } from "@/lib/format";
import { adminService } from "@/services/adminService";
import type { AdminUserSummary } from "@/types/admin";

export default function AdminUsersPage() {
  const { isAdmin } = useAuth();

  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<"ALL" | "CUSTOMER" | "ADMIN">("ALL");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  const loadUsers = useCallback(async () => {
    if (!isAdmin) return;
    setIsLoading(true);
    setError("");
    try {
      const list = await adminService.listUsers({
        q: search.trim() || undefined,
        role: roleFilter,
      });
      setUsers(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat daftar pelanggan.");
    } finally {
      setIsLoading(false);
    }
  }, [isAdmin, roleFilter, search]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadUsers();
    }, 150);
    return () => clearTimeout(t);
  }, [loadUsers]);

  const customersOnly = users.filter((u) => u.role === "CUSTOMER");
  const totalSpentAll = users.reduce((acc, u) => acc + u.totalSpent, 0);

  return (
    <AdminShell activeSection="users">
      <div className="flex flex-col gap-6">
        <div className="border-b border-[var(--color-hairline)] pb-4">
          <p className="font-mono text-xs uppercase tracking-[0.06em] text-[var(--color-ink-muted)]">
            MONITORING PELANGGAN &amp; AKUN
          </p>
          <h1 className="font-display-section mt-1 text-[var(--color-ink)]">
            DAFTAR PELANGGAN &amp; PENGGUNA
          </h1>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="border border-[var(--color-hairline)] bg-[var(--color-surface)] p-4">
            <p className="font-mono text-xs uppercase text-[var(--color-ink-muted)]">
              TOTAL PELANGGAN (CUSTOMER)
            </p>
            <p className="mt-1.5 text-2xl font-bold text-[var(--color-ink)] tabular-nums">
              {customersOnly.length}
            </p>
          </div>
          <div className="border border-[var(--color-hairline)] bg-[var(--color-surface)] p-4">
            <p className="font-mono text-xs uppercase text-[var(--color-ink-muted)]">
              TOTAL AKUN TERDAFTAR
            </p>
            <p className="mt-1.5 text-2xl font-bold text-[var(--color-ink)] tabular-nums">
              {users.length}
            </p>
          </div>
          <div className="border border-[var(--color-hairline)] bg-[var(--color-surface)] p-4">
            <p className="font-mono text-xs uppercase text-[var(--color-ink-muted)]">
              AKUMULASI BELANJA PELANGGAN
            </p>
            <p className="mt-1.5 text-2xl font-bold text-[var(--color-ink)] tabular-nums">
              {formatIDR(totalSpentAll)}
            </p>
          </div>
        </div>

        {/* Filter */}
        <div className="grid grid-cols-1 gap-3 border border-[var(--color-hairline)] bg-[var(--color-surface)] p-4 md:grid-cols-3">
          <div className="relative md:col-span-2">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--color-ink-muted)]"
              strokeWidth={1.5}
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama lengkap, email, atau nomor HP..."
              className="h-10 w-full rounded-[4px] border border-[var(--color-control-border)] bg-[var(--color-surface)] pl-9 pr-3 text-xs"
            />
          </div>
          <select
            aria-label="Filter Role"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as "ALL" | "CUSTOMER" | "ADMIN")}
            className="h-10 rounded-[4px] border border-[var(--color-control-border)] bg-[var(--color-surface)] px-3 text-xs font-semibold"
          >
            <option value="ALL">Semua Role</option>
            <option value="CUSTOMER">CUSTOMER</option>
            <option value="ADMIN">ADMIN</option>
          </select>
        </div>

        {error ? (
          <div
            role="alert"
            className="border border-[var(--color-danger-fg)]/30 bg-[var(--color-danger-bg)] p-4 text-xs text-[var(--color-danger-fg)]"
          >
            {error}
          </div>
        ) : isLoading ? (
          <div className="h-64 animate-pulse bg-[var(--color-surface)]" />
        ) : users.length === 0 ? (
          <div className="border border-[var(--color-hairline)] bg-[var(--color-surface)] p-10 text-center">
            <p className="text-sm font-semibold text-[var(--color-ink)]">
              Tidak ada pengguna yang cocok dengan pencarian.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto border border-[var(--color-hairline)] bg-[var(--color-surface)]">
            <table className="w-full min-w-[820px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--color-hairline)] bg-[var(--color-surface-muted)] font-mono uppercase text-[var(--color-ink-muted)]">
                  <th className="px-4 py-3">NAMA</th>
                  <th className="px-3 py-3">EMAIL</th>
                  <th className="px-3 py-3">NO. HP</th>
                  <th className="px-3 py-3">ROLE</th>
                  <th className="px-3 py-3">TANGGAL DAFTAR</th>
                  <th className="px-3 py-3 text-right">TOTAL ORDER</th>
                  <th className="px-4 py-3 text-right">TOTAL BELANJA</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-hairline)]">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-[var(--color-surface-muted)]/50">
                    <td className="px-4 py-3.5 font-semibold text-[var(--color-ink)]">
                      <span>{u.fullName}</span>
                      {u.hasGoogleAuth ? (
                        <span className="ml-2 rounded-[2px] border border-[var(--color-hairline)] bg-[var(--color-surface-muted)] px-1.5 py-0.5 font-mono text-xs text-[var(--color-ink-muted)]">
                          GOOGLE
                        </span>
                      ) : null}
                    </td>
                    <td className="px-3 py-3.5 font-mono text-[var(--color-ink-secondary)]">
                      {u.email}
                    </td>
                    <td className="px-3 py-3.5 font-mono text-[var(--color-ink-secondary)]">
                      {u.phone || "-"}
                    </td>
                    <td className="px-3 py-3.5">
                      <span
                        className={`rounded-[2px] px-2 py-0.5 font-mono text-xs font-semibold ${
                          u.role === "ADMIN"
                            ? "bg-[var(--color-ink)] text-[var(--color-inverse)]"
                            : "border border-[var(--color-hairline)] bg-[var(--color-surface-muted)] text-[var(--color-ink)]"
                        }`}
                      >
                        {u.role}
                      </span>
                    </td>
                    <td className="px-3 py-3.5 font-mono text-[var(--color-ink-muted)]">
                      {formatDateWIB(u.createdAt)}
                    </td>
                    <td className="px-3 py-3.5 text-right font-mono font-semibold text-[var(--color-ink)] tabular-nums">
                      {u.orderCount}
                    </td>
                    <td className="px-4 py-3.5 text-right font-semibold text-[var(--color-ink)] tabular-nums">
                      {formatIDR(u.totalSpent)}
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
