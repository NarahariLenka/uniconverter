"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Menu, Search, X } from "lucide-react";
import { CATEGORIES } from "@/lib/tools/registry";
import { ThemeToggle } from "@/components/theme";
import { setPaletteOpen } from "@/components/command-palette";
import { Kbd } from "@/components/ui/misc";
import { cn } from "@/lib/utils";

export function Logo({ className }: { className?: string }) {
  return (
    <Link href="/" className={cn("group flex items-center gap-2.5 rounded-lg", className)} aria-label="UniConvert home">
      <svg viewBox="0 0 32 32" className="size-7" aria-hidden="true">
        <rect width="32" height="32" rx="9" className="fill-ink" />
        <path d="M10 9v8.5a6 6 0 0 0 12 0V9" fill="none" className="stroke-bg" strokeWidth="3" strokeLinecap="round" />
        <circle cx="22" cy="9" r="2.6" className="fill-brand transition-transform duration-300 group-hover:translate-y-[1px]" />
      </svg>
      <span className="text-[17px] font-semibold tracking-tight text-ink">UniConvert</span>
    </Link>
  );
}

export function SiteHeader() {
  const pathname = usePathname();
  const [menu, setMenu] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Close the mobile menu on navigation (adjust state during render).
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setMenu(false);
  }

  return (
    <header className={cn("sticky top-0 z-50 border-b transition-colors duration-200", scrolled || menu ? "glass border-line" : "border-transparent")}>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-ink focus:px-3 focus:py-2 focus:text-bg">
        Skip to content
      </a>
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 sm:px-6">
        <Logo />
        <nav aria-label="Categories" className="ml-6 hidden items-center gap-1 lg:flex">
          {CATEGORIES.map((c) => {
            const href = `/category/${c.id}`;
            const active = pathname === href;
            return (
              <Link
                key={c.id}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn("rounded-lg px-3 py-2 text-[13.5px] font-medium transition-colors", active ? "bg-surface-2 text-ink" : "text-ink-2 hover:bg-surface-2 hover:text-ink")}
              >
                {c.name}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="hidden h-9 items-center gap-2 rounded-xl border border-line bg-surface px-3 text-[13px] text-muted shadow-soft transition-colors hover:border-line-strong hover:text-ink sm:flex"
            aria-label="Search tools (Ctrl+K)"
          >
            <Search className="size-4" aria-hidden="true" />
            <span className="pr-6">Search tools…</span>
            <Kbd>Ctrl K</Kbd>
          </button>
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="inline-flex size-9 items-center justify-center rounded-lg text-ink-2 hover:bg-surface-2 sm:hidden"
            aria-label="Search tools"
          >
            <Search className="size-[18px]" />
          </button>
          <ThemeToggle />
          <button
            type="button"
            className="inline-flex size-9 items-center justify-center rounded-lg text-ink-2 hover:bg-surface-2 lg:hidden"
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
        <nav id="mobile-nav" aria-label="Mobile" className="animate-fade-up border-t border-line px-4 pb-4 pt-2 lg:hidden">
          <ul className="grid gap-1">
            <li>
              <Link href="/tools" className="block rounded-xl px-3 py-3 text-[15px] font-medium text-ink hover:bg-surface-2">
                All tools
              </Link>
            </li>
            {CATEGORIES.map((c) => (
              <li key={c.id}>
                <Link href={`/category/${c.id}`} className="flex items-center justify-between rounded-xl px-3 py-3 text-[15px] text-ink-2 hover:bg-surface-2">
                  {c.name}
                  <span className="text-[12px] text-muted">{c.blurb.split(".")[0]}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </header>
  );
}
