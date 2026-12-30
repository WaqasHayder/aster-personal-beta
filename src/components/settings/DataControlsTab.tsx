"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Download, AlertTriangle, Trash2, X } from "lucide-react";
import { useToast } from "@/components/providers/ToastProvider";

export function DataControlsTab() {
  const router = useRouter();
  const { toast } = useToast();
  const [exporting, setExporting] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmText, setConfirmText] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleExport = async () => {
    setExporting(true);
    try {
      const res = await fetch("/api/settings/export");
      if (!res.ok) throw new Error();
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `aster-ai-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast("Your data export has downloaded", "success");
    } catch {
      toast("Failed to export account data", "error");
    } finally {
      setExporting(false);
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (confirmText.trim().toUpperCase() !== "DELETE") {
      setError('Type "DELETE" to confirm permanent deletion.');
      return;
    }

    setDeleting(true);
    try {
      const res = await fetch("/api/settings/account", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || "Failed to delete account.");
        return;
      }
      toast("Account deleted", "info");
      router.push("/auth/sign-in");
    } catch {
      setError("Network error while deleting account.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Export Data */}
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-sm font-medium text-[var(--text-primary)]">
            Export all my data
          </h2>
          <p className="text-xs text-[var(--text-muted)] max-w-lg leading-relaxed">
            Download a portable JSON archive of your profile, preferences, projects, conversations, messages, memories, and artifacts.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExport}
          disabled={exporting}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-default)] text-xs font-medium text-[var(--text-primary)] transition-colors shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          {exporting ? "Preparing export..." : "Export JSON"}
        </button>
      </div>

      {/* Danger Zone: Delete Account */}
      <div className="rounded-2xl bg-red-500/[0.04] border border-red-500/25 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-red-500/15 text-[var(--status-error)] flex items-center justify-center shrink-0">
            <AlertTriangle className="w-4 h-4" />
          </div>
          <div className="space-y-1">
            <h2 className="text-sm font-medium text-[var(--text-primary)]">
              Delete account
            </h2>
            <p className="text-xs text-[var(--text-secondary)] max-w-lg leading-relaxed">
              Permanently erase your account, conversations, uploaded files, projects, and saved memories. This action cannot be undone.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setPassword("");
            setConfirmText("");
            setError(null);
            setDeleteOpen(true);
          }}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-red-500/90 hover:bg-red-500 text-white text-xs font-medium transition-colors shrink-0"
        >
          <Trash2 className="w-3.5 h-3.5" />
          Delete account
        </button>
      </div>

      {/* Delete Confirmation Modal */}
      {deleteOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
          onClick={() => setDeleteOpen(false)}
        >
          <form
            onSubmit={handleDeleteAccount}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-red-500/30 p-6 space-y-4 shadow-[var(--shadow-elevated)]"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-medium text-[var(--text-primary)]">
                Confirm account deletion
              </h3>
              <button
                type="button"
                onClick={() => setDeleteOpen(false)}
                className="p-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              This will permanently delete your Aster account and all associated data. Enter your password and type{" "}
              <strong className="text-[var(--text-primary)]">DELETE</strong> to proceed.
            </p>

            {error && (
              <div className="px-3 py-2 rounded-xl bg-red-500/10 border border-red-500/25 text-xs text-[var(--status-error)]">
                {error}
              </div>
            )}

            <div className="space-y-3">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-[var(--text-secondary)]">
                  Password
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-default)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-red-500/60"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-[var(--text-secondary)]">
                  Type DELETE to confirm
                </label>
                <input
                  type="text"
                  value={confirmText}
                  onChange={(e) => setConfirmText(e.target.value)}
                  placeholder="DELETE"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-default)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-red-500/60"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteOpen(false)}
                className="px-3.5 py-2 rounded-xl text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={deleting}
                className="px-4 py-2 rounded-xl text-xs font-medium bg-red-500 hover:bg-red-600 text-white disabled:opacity-50"
              >
                {deleting ? "Deleting..." : "Permanently delete"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
