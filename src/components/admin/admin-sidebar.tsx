"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ChevronDown, ExternalLink, Search } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { navFor } from "@/config/admin-nav";
import type { Permissions } from "@/features/auth/permissions";
import { cn } from "@/lib/utils";

export function isActivePath(pathname: string, href: string) {
  return href === "/admin" || href === "/super-admin" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
}

export type NavAccess = { permissions: Permissions; isSuperAdmin: boolean } | null;

const OPEN_KEY = "kd-admin-nav-open";

/**
 * Grouped side menu: each section folds open/closed (remembered on this device), the section
 * holding the current page always opens, and the search box filters every page by name or
 * section so nothing is more than one tap away.
 */
export function AdminNavLinks({ onNavigate, access }: { onNavigate?: () => void; access: NavAccess }) {
  const pathname = usePathname();
  const groups = navFor(access?.permissions ?? null, access?.isSuperAdmin);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<Record<string, boolean>>({});
  useEffect(() => {
    try {
      // Restored after mount so the server and first client render match.
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read of this device's saved menu state
      setOpen(JSON.parse(localStorage.getItem(OPEN_KEY) ?? "{}"));
    } catch {}
  }, []);
  // Only the most specific matching link is highlighted (e.g. /admin/service/slabs, not /admin/service too).
  const best = groups
    .flatMap((g) => g.items.map((i) => i.href))
    .filter((h) => !h.includes("?") && isActivePath(pathname, h))
    .sort((a, b) => b.length - a.length)[0];
  const q = query.trim().toLowerCase();
  const shown = q
    ? groups
        .map((g) => ({ ...g, items: g.items.filter((i) => `${i.title} ${g.label}`.toLowerCase().includes(q)) }))
        .filter((g) => g.items.length)
    : groups;
  const toggle = (label: string, now: boolean) => {
    // Accordion: opening one section closes the others.
    const next = { ...Object.fromEntries(Object.keys(open).map((k) => [k, false])), ...Object.fromEntries(groups.map((g) => [g.label, false])), [label]: !now };
    setOpen(next);
    try {
      localStorage.setItem(OPEN_KEY, JSON.stringify(next));
    } catch {}
  };

  return (
    <nav aria-label="Admin" className="flex flex-col gap-3">
      <label className="relative block px-1">
        <span className="sr-only">Search admin menu</span>
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-white/40" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search menu…"
          className="h-9 w-full rounded-lg border border-white/10 bg-white/5 pr-3 pl-9 text-sm text-white placeholder:text-white/40 focus:border-gold/60 focus:outline-none"
        />
      </label>
      {shown.length === 0 ? <p className="px-3 text-sm text-white/50">No menu item matches “{query}”.</p> : null}
      {shown.map((group) => {
        const hasActive = group.items.some((i) => i.href === best);
        const single = group.items.length === 1;
        const isOpen = q !== "" || single || (open[group.label] ?? (hasActive || group.label === "Main"));
        return (
          <div key={group.label}>
            {single ? null : (
              <button
                type="button"
                onClick={() => toggle(group.label, isOpen)}
                aria-expanded={isOpen}
                className="flex w-full items-center justify-between rounded-md px-3 py-1.5 text-[0.68rem] font-semibold tracking-[0.16em] text-white/45 uppercase hover:text-white/80"
              >
                <span>{group.label}</span>
                <span className="flex items-center gap-1.5">
                  {hasActive && !isOpen ? <span aria-hidden className="size-1.5 rounded-full bg-gold" /> : null}
                  <ChevronDown aria-hidden className={cn("size-3.5 transition-transform", isOpen ? "rotate-180" : "")} />
                </span>
              </button>
            )}
            {isOpen ? (
              <ul className="mt-0.5 flex flex-col gap-0.5">
                {group.items.map((item) => {
                  const active = item.href === best;
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={onNavigate}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors duration-200",
                          active ? "bg-sidebar-accent text-white" : "text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-white",
                        )}
                      >
                        {active ? <span aria-hidden className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-gold" /> : null}
                        <item.icon aria-hidden className={cn("size-[18px] shrink-0", active ? "text-gold" : "text-white/50 group-hover:text-white/80")} />
                        {item.title}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </div>
        );
      })}
    </nav>
  );
}

export function AdminSidebar({ access }: { access: NavAccess }) {
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col bg-sidebar text-sidebar-foreground lg:flex">
      <div className="flex h-16 items-center border-b border-sidebar-border px-6">
        <Link href="/admin" aria-label="KING DAY admin home">
          <Logo tone="light" />
        </Link>
      </div>
      <div className="flex-1 overflow-y-auto px-3 py-6">
        <AdminNavLinks access={access} />
      </div>
      <div className="border-t border-sidebar-border p-3">
        <Link
          href="/"
          target="_blank"
          className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-white/60 transition-colors hover:bg-sidebar-accent hover:text-white"
        >
          <ExternalLink aria-hidden className="size-4" /> View store
        </Link>
      </div>
    </aside>
  );
}
