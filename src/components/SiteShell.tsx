"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpen,
  Sprout,
  Bookmark,
  PenSquare,
  ClipboardCheck,
  ShieldCheck,
  Search,
  UserCheck,
  Lock,
  Menu,
  X,
} from "lucide-react";
import {
  AuthSessionState,
  ClinicalEntry,
  ROLE_META,
  canAccessStudio,
  canManageUsers,
  canReviewEntry,
} from "@/lib/types";
import { AuthModal } from "./AuthModal";
import { CommandSearchModal } from "./CommandSearchModal";

interface SiteShellProps {
  session: AuthSessionState;
  entriesForSearch: ClinicalEntry[];
  children: React.ReactNode;
}

export function SiteShell({
  session,
  entriesForSearch,
  children,
}: SiteShellProps) {
  const pathname = usePathname();
  const [authOpen, setAuthOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!session.user && typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      if (sp.get("auth") === "signin") {
        const timer = window.setTimeout(() => setAuthOpen(true), 0);
        return () => window.clearTimeout(timer);
      }
    }
    return undefined;
  }, [session.user]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const navItems = [
    {
      href: "/",
      label: "Clinical Ledger",
      icon: BookOpen,
      show: true,
      match: (p: string) => p === "/" || p.startsWith("/entries"),
    },
    {
      href: "/herbs",
      label: "Materia Medica",
      icon: Sprout,
      show: true,
      match: (p: string) => p.startsWith("/herbs"),
    },
    {
      href: "/bookmarks",
      label: "Saved",
      icon: Bookmark,
      show: true,
      match: (p: string) => p.startsWith("/bookmarks"),
    },
    {
      href: "/studio",
      label: "Editorial Studio",
      icon: PenSquare,
      show: canAccessStudio(session.role),
      match: (p: string) => p.startsWith("/studio"),
    },
    {
      href: "/review",
      label: "Clinical Review",
      icon: ClipboardCheck,
      show: canReviewEntry(session.role),
      match: (p: string) => p.startsWith("/review"),
    },
    {
      href: "/admin",
      label: "RBAC & Admin",
      icon: ShieldCheck,
      show: canManageUsers(session.role),
      match: (p: string) => p.startsWith("/admin"),
    },
  ].filter((item) => item.show);

  const roleMeta = ROLE_META[session.role];

  return (
    <div className="min-h-screen flex flex-col">
      <header className="no-print sticky top-0 z-30 border-b border-[var(--line-strong)] bg-[var(--paper)]/92 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="flex items-center justify-between gap-4 py-3.5">
            <Link href="/" className="flex items-center gap-3 group min-w-0">
              <div className="w-10 h-10 rounded-full border-[1.5px] border-[var(--ink)] bg-[var(--paper-raised)] flex items-center justify-center text-lg shadow-xs group-hover:scale-105 transition-transform shrink-0">
                🌿
              </div>
              <div className="min-w-0">
                <h1 className="font-serif text-lg sm:text-xl font-semibold tracking-tight leading-none text-[var(--ink)] truncate">
                  Pashu Ayurveda
                </h1>
                <p className="text-xs italic text-[var(--ink-soft)] mt-1 truncate">
                  A working clinical reference &middot; Dr. Ravi Bhat
                </p>
              </div>
            </Link>

            <nav className="hidden lg:flex items-center gap-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = item.match(pathname);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                      active
                        ? "bg-[var(--ink)] text-[var(--paper-raised)]"
                        : "text-[var(--ink-soft)] hover:text-[var(--ink)] hover:bg-[var(--paper-subtle)]"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="inline-flex items-center gap-2 rounded-full border border-[var(--line-strong)] bg-[var(--paper-raised)] px-3 py-1.5 text-xs sm:text-sm text-[var(--ink-soft)] hover:border-[var(--ink)] hover:text-[var(--ink)] transition-colors"
                title="Search protocols & herbs (Ctrl+K)"
              >
                <Search className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Search</span>
                <kbd className="hidden md:inline-block rounded border border-[var(--line)] bg-[var(--paper)] px-1.5 py-0.2 font-mono text-[10px] text-[var(--ink-soft)]">
                  ⌘K
                </kbd>
              </button>

              <button
                type="button"
                onClick={() => setAuthOpen(true)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                  session.user && (session.role !== "viewer" || !session.isDemoPreview)
                    ? roleMeta.badgeClass
                    : "border-[var(--line-strong)] bg-[var(--paper-raised)] text-[var(--ink)] hover:bg-[var(--paper-subtle)]"
                }`}
                title="Account & RBAC Role"
              >
                {session.user ? (
                  <UserCheck className="w-3.5 h-3.5" />
                ) : (
                  <Lock className="w-3.5 h-3.5" />
                )}
                <span>
                  {session.isDemoPreview
                    ? `Preview: ${roleMeta.shortLabel}`
                    : session.user
                      ? roleMeta.shortLabel
                      : "Sign In"}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setMobileMenuOpen((v) => !v)}
                className="lg:hidden rounded-full border border-[var(--line-strong)] bg-[var(--paper-raised)] p-2 text-[var(--ink)]"
                aria-label="Toggle navigation"
              >
                {mobileMenuOpen ? (
                  <X className="w-4 h-4" />
                ) : (
                  <Menu className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          {mobileMenuOpen && (
            <div className="lg:hidden pb-3 pt-1 flex flex-wrap gap-1.5 border-t border-[var(--line)]">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = item.match(pathname);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium ${
                      active
                        ? "bg-[var(--ink)] text-[var(--paper-raised)]"
                        : "border border-[var(--line)] bg-[var(--paper-raised)] text-[var(--ink-soft)]"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-7 sm:py-9">
        {children}
      </main>

      <footer className="no-print border-t border-[var(--line-strong)] bg-[var(--paper-subtle)]/35 mt-12">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-[var(--ink-soft)]">
          <span>
            &copy; {new Date().getFullYear()} Pashu Ayurveda Repository &mdash; compiled &amp; maintained by Dr. Ravi Bhat
          </span>
          <span className="italic">
            Reference material only. Always seek prompt veterinary care for severe or notifiable disease.
          </span>
        </div>
      </footer>

      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        session={session}
      />
      <CommandSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        entries={entriesForSearch}
      />
    </div>
  );
}
