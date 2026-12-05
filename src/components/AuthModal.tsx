"use client";

import React, { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Shield,
  X,
  LogIn,
  UserPlus,
  LogOut,
  Check,
  Sparkles,
  Database,
} from "lucide-react";
import { AuthSessionState, ROLE_META, UserRole } from "@/lib/types";
import {
  setDemoRoleAction,
  signInAction,
  signOutAction,
  signUpAction,
} from "@/app/actions";
import { useToast } from "./ToastContext";

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  session: AuthSessionState;
}

export function AuthModal({ open, onClose, session }: AuthModalProps) {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [isPending, startTransition] = useTransition();
  const { showToast } = useToast();
  const router = useRouter();

  if (!open) return null;

  const handleAuthSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    startTransition(async () => {
      const res =
        mode === "signin"
          ? await signInAction(formData)
          : await signUpAction(formData);
      if (res.ok) {
        showToast(res.message, "success");
        onClose();
        if (typeof window !== "undefined") {
          const next = new URLSearchParams(window.location.search).get("next");
          if (next && next.startsWith("/") && !next.startsWith("//")) {
            router.push(next);
          }
        }
        router.refresh();
      } else {
        showToast(res.message, "error");
      }
    });
  };

  const handleSignOut = () => {
    startTransition(async () => {
      const res = await signOutAction();
      showToast(res.message, res.ok ? "info" : "error");
      onClose();
      router.refresh();
    });
  };

  const handleDemoRoleSwitch = (role: UserRole) => {
    startTransition(async () => {
      const res = await setDemoRoleAction(role);
      showToast(res.message, res.ok ? "success" : "error");
      onClose();
      router.refresh();
    });
  };

  const roles: UserRole[] = ["viewer", "editor", "reviewer", "admin"];

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-[#241B12]/50 backdrop-blur-[2px] p-4 sm:p-8 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] shadow-2xl overflow-hidden my-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--line)] bg-[var(--paper-subtle)]/50">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-full border border-[var(--line-strong)] bg-[var(--paper-raised)] flex items-center justify-center">
              <Shield className="w-4 h-4 text-[var(--sage-deep)]" />
            </div>
            <div>
              <h3 className="text-lg font-semibold leading-tight">
                {session.configured
                  ? session.user
                    ? "Account & Clinical Role"
                    : "Sign In to Pashu Ayurveda"
                  : "RBAC Preview & Supabase Status"}
              </h3>
              <p className="text-xs text-[var(--ink-soft)]">
                Role-based clinical access control
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-[var(--ink-soft)] hover:bg-[var(--paper-subtle)] hover:text-[var(--ink)]"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {!session.configured ? (
            <>
              <div className="rounded-xl border border-[#BE7A2B]/40 bg-[#FBF3E4] p-4 text-sm text-[#613A0F] space-y-1.5">
                <div className="flex items-center gap-2 font-semibold">
                  <Database className="w-4 h-4 shrink-0" />
                  <span>Supabase Preview Mode Active</span>
                </div>
                <p className="text-xs leading-relaxed opacity-90">
                  Add <code className="font-mono bg-white/70 px-1 rounded">NEXT_PUBLIC_SUPABASE_URL</code>{" "}
                  and <code className="font-mono bg-white/70 px-1 rounded">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>{" "}
                  to <code className="font-mono bg-white/70 px-1 rounded">.env.local</code> and run{" "}
                  <code className="font-mono bg-white/70 px-1 rounded">supabase/migrations/001_initial_schema.sql</code>{" "}
                  for live Postgres persistence &amp; Supabase Auth.
                </p>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--ink-soft)]">
                  <Sparkles className="w-3.5 h-3.5 text-[var(--ochre)]" />
                  <span>Switch Preview Role to Explore RBAC</span>
                </div>
                <div className="grid grid-cols-1 gap-2">
                  {roles.map((r) => {
                    const meta = ROLE_META[r];
                    const active = session.role === r;
                    return (
                      <button
                        key={r}
                        type="button"
                        disabled={isPending}
                        onClick={() => handleDemoRoleSwitch(r)}
                        className={`text-left rounded-xl border p-3.5 transition-all ${
                          active
                            ? "border-[var(--sage-deep)] bg-[#EFF2E6]/70 ring-1 ring-[var(--sage-deep)]"
                            : "border-[var(--line)] bg-[var(--paper)]/50 hover:border-[var(--line-strong)] hover:bg-[var(--paper)]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-sm text-[var(--ink)]">
                            {meta.label}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${meta.badgeClass}`}
                          >
                            {active && <Check className="w-3 h-3" />}
                            {meta.shortLabel}
                          </span>
                        </div>
                        <p className="text-xs text-[var(--ink-soft)] mt-1 leading-relaxed">
                          {meta.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          ) : session.user ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-[var(--line)] bg-[var(--paper)] p-4 space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold">
                      {session.profile?.full_name || session.user.email}
                    </p>
                    <p className="text-xs text-[var(--ink-soft)]">
                      {session.user.email}
                    </p>
                  </div>
                  <span
                    className={`rounded-full border px-2.5 py-1 text-xs font-medium ${ROLE_META[session.role].badgeClass}`}
                  >
                    {ROLE_META[session.role].label}
                  </span>
                </div>
                <p className="text-xs text-[var(--ink-soft)] pt-1 border-t border-[var(--line)]">
                  {ROLE_META[session.role].description}
                </p>
                <ul className="space-y-1 pt-1">
                  {ROLE_META[session.role].capabilities.map((cap) => (
                    <li
                      key={cap}
                      className="flex items-center gap-2 text-xs text-[var(--ink)]"
                    >
                      <Check className="w-3.5 h-3.5 text-[var(--sage-deep)] shrink-0" />
                      <span>{cap}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-[var(--line-strong)] px-4 py-2 text-sm hover:bg-[var(--paper-subtle)]"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-2 rounded-lg bg-[var(--brick)] text-white px-4 py-2 text-sm font-medium hover:opacity-90 disabled:opacity-50"
                >
                  <LogOut className="w-4 h-4" />
                  Sign out
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex rounded-lg border border-[var(--line-strong)] bg-[var(--paper)] p-1">
                <button
                  type="button"
                  onClick={() => setMode("signin")}
                  className={`flex-1 rounded-md py-1.5 text-sm font-medium transition-colors ${
                    mode === "signin"
                      ? "bg-[var(--paper-raised)] text-[var(--ink)] shadow-sm"
                      : "text-[var(--ink-soft)] hover:text-[var(--ink)]"
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => setMode("signup")}
                  className={`flex-1 rounded-md py-1.5 text-sm font-medium transition-colors ${
                    mode === "signup"
                      ? "bg-[var(--paper-raised)] text-[var(--ink)] shadow-sm"
                      : "text-[var(--ink-soft)] hover:text-[var(--ink)]"
                  }`}
                >
                  Create Account
                </button>
              </div>

              <form onSubmit={handleAuthSubmit} className="space-y-3.5">
                {mode === "signup" && (
                  <div>
                    <label className="block text-xs font-medium text-[var(--ink-soft)] mb-1">
                      Full Name / Title
                    </label>
                    <input
                      name="full_name"
                      type="text"
                      required
                      placeholder="e.g. Dr. Ravi Bhat"
                      className="w-full rounded-lg border border-[var(--line-strong)] bg-[var(--paper)] px-3 py-2 text-sm focus:border-[var(--sage)] focus:outline-none"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-[var(--ink-soft)] mb-1">
                    Email Address
                  </label>
                  <input
                    name="email"
                    type="email"
                    required
                    placeholder="clinician@example.com"
                    className="w-full rounded-lg border border-[var(--line-strong)] bg-[var(--paper)] px-3 py-2 text-sm focus:border-[var(--sage)] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[var(--ink-soft)] mb-1">
                    Password
                  </label>
                  <input
                    name="password"
                    type="password"
                    required
                    minLength={6}
                    placeholder="Minimum 6 characters"
                    className="w-full rounded-lg border border-[var(--line-strong)] bg-[var(--paper)] px-3 py-2 text-sm focus:border-[var(--sage)] focus:outline-none"
                  />
                </div>

                {mode === "signup" && (
                  <p className="text-[11px] text-[var(--ink-soft)] leading-relaxed">
                    New accounts start with the <strong>Viewer</strong> role (the very first registered user in a fresh database is automatically promoted to <strong>Admin</strong>).
                  </p>
                )}

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-lg border border-[var(--line-strong)] px-4 py-2 text-sm hover:bg-[var(--paper-subtle)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isPending}
                    className="inline-flex items-center gap-2 rounded-lg bg-[var(--ink)] text-[var(--paper-raised)] px-4 py-2 text-sm font-medium hover:bg-[var(--sage-deep)] disabled:opacity-50"
                  >
                    {mode === "signin" ? (
                      <>
                        <LogIn className="w-4 h-4" />
                        {isPending ? "Signing in..." : "Sign In"}
                      </>
                    ) : (
                      <>
                        <UserPlus className="w-4 h-4" />
                        {isPending ? "Creating..." : "Create Account"}
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
