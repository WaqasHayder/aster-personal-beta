"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Search, Shield, User as UserIcon, Ban, CheckCircle2 } from "lucide-react";
import { cn, formatRelativeDate } from "@/lib/utils";
import { useToast } from "@/components/providers/ToastProvider";
import { AsterLoadingSpinner } from "@/components/brand/AsterLogo";

interface AdminUserRow {
  id: string;
  name: string;
  email: string;
  role: "USER" | "ADMIN" | string;
  isActive: boolean;
  createdAt: string;
  _count?: {
    conversations: number;
    usageRecords: number;
  };
}

export function UsersTab() {
  const { toast } = useToast();
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/users");
      if (res.ok) {
        const data = await res.json();
        setUsers(Array.isArray(data) ? data : data.users ?? []);
      }
    } catch {
      toast("Failed to load users", "error");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q)
    );
  }, [users, search]);

  const updateUser = async (
    u: AdminUserRow,
    patch: { role?: string; isActive?: boolean }
  ) => {
    setUpdatingId(u.id);
    try {
      const res = await fetch(`/api/admin/users/${u.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(data?.error || "Could not update user", "error");
        return;
      }
      setUsers((prev) =>
        prev.map((item) => (item.id === u.id ? { ...item, ...patch } : item))
      );
      toast("User updated", "success");
    } catch {
      toast("Network error updating user", "error");
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-medium text-[var(--text-primary)]">Users</h2>
          <p className="text-xs text-[var(--text-muted)]">
            Manage workspace accounts, administrator privileges, and active status.
          </p>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter users..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--border-strong)]"
          />
        </div>
      </div>

      {loading ? (
        <div className="py-16 flex justify-center">
          <AsterLoadingSpinner size={24} />
        </div>
      ) : (
        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                  <th className="py-3 px-5 font-medium">User</th>
                  <th className="py-3 px-4 font-medium">Role</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Chats</th>
                  <th className="py-3 px-4 font-medium text-right">Requests</th>
                  <th className="py-3 px-4 font-medium">Joined</th>
                  <th className="py-3 px-5 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
                {filtered.map((u) => {
                  const busy = updatingId === u.id;
                  return (
                    <tr key={u.id} className="hover:bg-[var(--bg-hover)] transition-colors">
                      <td className="py-3.5 px-5">
                        <p className="text-[13px] font-medium text-[var(--text-primary)]">
                          {u.name}
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)]">{u.email}</p>
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium",
                            u.role === "ADMIN"
                              ? "bg-[var(--accent-muted)] text-[var(--accent)]"
                              : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
                          )}
                        >
                          {u.role === "ADMIN" ? (
                            <Shield className="w-3 h-3" />
                          ) : (
                            <UserIcon className="w-3 h-3" />
                          )}
                          {u.role}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium",
                            u.isActive
                              ? "bg-emerald-500/15 text-[var(--status-success)]"
                              : "bg-red-500/15 text-[var(--status-error)]"
                          )}
                        >
                          {u.isActive ? "Active" : "Suspended"}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-[var(--text-secondary)]">
                        {u._count?.conversations ?? 0}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-[var(--text-secondary)]">
                        {u._count?.usageRecords ?? 0}
                      </td>
                      <td className="py-3.5 px-4 text-[var(--text-muted)] whitespace-nowrap">
                        {formatRelativeDate(u.createdAt)}
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              updateUser(u, {
                                role: u.role === "ADMIN" ? "USER" : "ADMIN",
                              })
                            }
                            className="px-2.5 py-1 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-primary)] disabled:opacity-50"
                          >
                            {u.role === "ADMIN" ? "Make User" : "Make Admin"}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              updateUser(u, { isActive: !u.isActive })
                            }
                            className={cn(
                              "inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] disabled:opacity-50",
                              u.isActive
                                ? "border-red-500/25 text-[var(--status-error)] hover:bg-red-500/10"
                                : "border-emerald-500/25 text-[var(--status-success)] hover:bg-emerald-500/10"
                            )}
                          >
                            {u.isActive ? (
                              <>
                                <Ban className="w-3 h-3" />
                                Suspend
                              </>
                            ) : (
                              <>
                                <CheckCircle2 className="w-3 h-3" />
                                Activate
                              </>
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
