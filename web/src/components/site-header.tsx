"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Menu, Search, X } from "@/components/icons";
import { CATEGORIES } from "@/lib/tools/registry";
import { ThemeToggle } from "@/components/theme";
import { setPaletteOpen } from "@/lib/palette-store";
import { Kbd } from "@/components/ui/misc";
import { cn } from "@/lib/utils";

export function Logo({ className }: { className?: string }) {
  return (
    <Link href="/" className={cn("flex items-center gap-2 rounded", className)} aria-label="UniConvert home">
      <svg viewBox="0 0 32 32" className="size-6" aria-hidden="true">
        <rect width="32" height="32" rx="7" className="fill-ink" />
        <path d="M10 9v8.5a6 6 0 0 0 12 0V9" fill="none" className="stroke-bg" strokeWidth="3" strokeLinecap="round" />
        <circle cx="22" cy="9" r="2.6" className="fill-brand" />
      </svg>
      <span className="text-[16px] font-semibold tracking-tight text-ink">UniConvert</span>
    </Link>
  );
}

export function SiteHeader() {
  const pathname = usePathname();
  const [menu, setMenu] = useState(false);

  // Close the mobile menu on navigation (adjust state during render).
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setMenu(false);
  }

  return (
    <header className="sticky top-0 z-50 border-b border-line bg-bg">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:z-50 focus:rounded focus:bg-ink focus:px-3 focus:py-2 focus:text-bg">
        Skip to content
      </a>
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4 sm:px-6">
        <Logo />
        <nav aria-label="Categories" className="ml-5 hidden items-center lg:flex">
          {CATEGORIES.map((c) => {
            const href = `/category/${c.id}`;
            const active = pathname === href;
            return (
              <Link
                key={c.id}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn("rounded px-2.5 py-1.5 text-sm transition-colors", active ? "font-medium text-ink" : "text-muted hover:text-ink")}
              >
                {c.name}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto flex items-center gap-1">
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="hidden h-9 w-60 items-center gap-2 rounded-md border border-line bg-surface px-2.5 text-sm text-muted transition-colors hover:border-line-strong hover:text-ink sm:flex"
            aria-label="Search tools (Ctrl+K)"
            aria-haspopup="dialog"
          >
            <Search className="size-4" />
            <span className="flex-1 text-left">Search tools</span>
            <Kbd>Ctrl K</Kbd>
          </button>
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="inline-flex size-10 items-center justify-center rounded-md text-ink-2 hover:bg-surface-2 sm:hidden"
            aria-label="Search tools"
            aria-haspopup="dialog"
          >
            <Search className="size-[18px]" />
          </button>
          <ThemeToggle />
          <button
            type="button"
            className="inline-flex size-10 items-center justify-center rounded-md text-ink-2 hover:bg-surface-2 lg:hidden"
            aria-expanded={menu}
            aria-controls="mobile-nav"
            aria-label={menu ? "Close menu" : "Open menu"}
            onClick={() => setMenu((m) => !m)}
          >
            {menu ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
      </div>
      {menu && (
        <nav id="mobile-nav" aria-label="Mobile" className="border-t border-line px-4 pb-3 pt-1 lg:hidden">
          <ul>
            <li>
              <Link href="/tools" className="block border-b border-line py-3 text-[15px] font-medium text-ink">
                All tools
              </Link>
            </li>
            {CATEGORIES.map((c) => (
              <li key={c.id}>
                <Link href={`/category/${c.id}`} className="block border-b border-line py-3 text-[15px] text-ink-2 last:border-0 hover:text-ink">
                  {c.name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </header>
  );
}
