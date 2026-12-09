"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Sprout,
  Bookmark,
  ShieldCheck,
  Search,
  UserCheck,
  Lock,
  Loader2,
  X,
} from "lucide-react";
import {
  AuthSessionState,
  ClinicalEntry,
  ROLE_META,
  isAdmin,
} from "@/lib/types";
import { AuthModal } from "./AuthModal";
import { CommandSearchModal } from "./CommandSearchModal";

interface ShellSearchContextValue {
  liveQuery: string;
  setLiveQuery: (q: string) => void;
  resetSignal: number;
  triggerHomeReset: () => void;
}

const ShellSearchContext = createContext<ShellSearchContextValue>({
  liveQuery: "",
  setLiveQuery: () => {},
  resetSignal: 0,
  triggerHomeReset: () => {},
});

export function useShellSearch() {
  return useContext(ShellSearchContext);
}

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
  const router = useRouter();
  const isHome = pathname === "/";

  const [authOpen, setAuthOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [liveQuery, setLiveQuery] = useState("");
  const [resetSignal, setResetSignal] = useState(0);

  useEffect(() => {
    const timer = window.setTimeout(() => setPendingHref(null), 0);
    return () => window.clearTimeout(timer);
  }, [pathname]);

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

  const triggerHomeReset = () => {
    setLiveQuery("");
    setResetSignal((n) => n + 1);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const navItems = [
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
      href: "/admin",
      label: "Admin Workspace",
      icon: ShieldCheck,
      show: isAdmin(session.role),
      match: (p: string) =>
        p.startsWith("/admin") ||
        p.startsWith("/studio") ||
        p.startsWith("/review"),
    },
  ].filter((item) => item.show);

  const roleMeta = ROLE_META[session.role];

  return (
    <ShellSearchContext.Provider
      value={{ liveQuery, setLiveQuery, resetSignal, triggerHomeReset }}
    >
      <div className="min-h-screen flex flex-col">
        {/* Hero Banner & Institutional Logos (Exact Zip UI) */}
        <div className="pa-brand no-print">
          <div>
            <h1>Pashu Ayurveda Prabodhana</h1>
            <p className="pa-subtitle">पशु आयुर्वेद प्रबोधन</p>
          </div>
          <div className="pa-strip">
            <figure>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/logo-moe.svg"
                alt="Ministry of Education, Government of India"
              />
              <figcaption>Ministry of Education</figcaption>
            </figure>
            <figure>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/logo-iks.jpg"
                alt="Indian Knowledge Systems"
              />
              <figcaption>Indian Knowledge Systems</figcaption>
            </figure>
            <figure>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/logo-sdm.jpg"
                alt="SDM College of Ayurveda, Udupi"
              />
              <figcaption>SDM College of Ayurveda, Udupi</figcaption>
            </figure>
          </div>
        </div>

        {/* Sticky Pill Toolbar */}
        <header className="pa-toolbar no-print">
          <div className="flex flex-wrap items-center gap-2 w-full">
            {isHome ? (
              <div className="relative flex-1 min-w-[180px] flex items-center">
                <input
                  id="search"
                  type="search"
                  value={liveQuery}
                  onChange={(e) => setLiveQuery(e.target.value)}
                  placeholder="Search all sections"
                  aria-label="Search all sections"
                  className="pa-search-input w-full"
                />
                {liveQuery && (
                  <button
                    type="button"
                    onClick={() => setLiveQuery("")}
                    aria-label="Clear search"
                    className="absolute right-2 rounded-full p-1 text-[var(--muted)] hover:text-[var(--ink)]"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="pa-search-input flex items-center justify-between text-left text-sm text-[var(--muted)] cursor-pointer"
                title="Search protocols & herbs (Ctrl+K)"
              >
                <span>Search all sections...</span>
                <kbd className="hidden md:inline-block rounded border border-[var(--line)] bg-[var(--card)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--muted)]">
                  ⌘K
                </kbd>
              </button>
            )}

            <div className="flex flex-wrap items-center gap-1.5">
              {!isHome && (
                <Link
                  href="/"
                  onClick={() => setPendingHref("/")}
                  className="pa-pill-btn text-xs sm:text-sm"
                >
                  {pendingHref === "/" ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : null}
                  <span>Home</span>
                </Link>
              )}

              {isHome && (
                <button
                  type="button"
                  onClick={() => setSearchOpen(true)}
                  className="pa-pill-btn text-xs hidden sm:inline-flex"
                  title="Quick jump search (Ctrl+K)"
                >
                  <Search className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">⌘K</span>
                </button>
              )}

              {navItems.map((item) => {
                const Icon = item.icon;
                const active = item.match(pathname);
                const isNavigating = pendingHref === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => {
                      if (item.href !== pathname) {
                        setPendingHref(item.href);
                      }
                    }}
                    className={`pa-pill-btn text-xs sm:text-sm ${
                      active ? "active" : ""
                    } ${isNavigating ? "opacity-80" : ""}`}
                  >
                    {isNavigating ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Icon className="w-3.5 h-3.5" />
                    )}
                    <span className="hidden sm:inline">{item.label}</span>
                  </Link>
                );
              })}

              <button
                type="button"
                onClick={() => setAuthOpen(true)}
                className="pa-pill-btn text-xs sm:text-sm"
                title="Account & RBAC Role"
              >
                {session.user ? (
                  <UserCheck className="w-3.5 h-3.5 text-[var(--forest2)]" />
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
            </div>
          </div>
        </header>

        {isHome ? (
          <div className="flex-1 w-full">{children}</div>
        ) : (
          <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-7 sm:py-9">
            {children}
          </main>
        )}

        {/* Floating Home & Top buttons */}
        <button
          type="button"
          className="pa-float-home no-print"
          aria-label="Back to home"
          onClick={() => {
            if (isHome) {
              triggerHomeReset();
            } else {
              router.push("/");
            }
          }}
        >
          ⌂ Home
        </button>
        <button
          type="button"
          className="pa-float-up no-print"
          aria-label="Back to top"
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
        >
          ↑ Top
        </button>

        {/* Footer */}
        <footer className="pa-footer no-print mt-12">
          <span>Pashu Ayurveda Prabodhana</span>
          <br />
          <small>
            &copy; {new Date().getFullYear()} SDM College of Ayurveda Hospital
            and Research Centre, Udupi. All rights reserved.
          </small>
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
    </ShellSearchContext.Provider>
  );
}
