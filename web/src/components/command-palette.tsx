"use client";
import { Command } from "cmdk";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Search, Star, History, Moon, Sun, ShieldCheck, FileText, Home } from "lucide-react";
import { useTheme } from "next-themes";
import { CATEGORIES, TOOLS, TOOL_MAP } from "@/lib/tools/registry";
import { ToolIcon } from "@/components/tool-icon";
import { useFavourites, useRecents } from "@/lib/store";
import { Kbd } from "@/components/ui/misc";

let open = false;
const listeners = new Set<() => void>();
export function setPaletteOpen(v: boolean) {
  open = v;
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Word-based matching that prefers tool-name hits over cmdk's loose fuzzy match. */
function paletteFilter(value: string, search: string, keywords?: string[]) {
  const terms = search.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!terms.length) return 1;
  const name = value.toLowerCase();
  const hay = `${name} ${(keywords ?? []).join(" ").toLowerCase()}`;
  if (!terms.every((t) => hay.includes(t))) return 0;
  if (terms.every((t) => name.includes(t))) return name.startsWith(terms[0]) ? 1 : 0.9;
  return 0.5;
}

export function CommandPalette() {
  const isOpen = useSyncExternalStore(subscribe, () => open, () => false);
  const router = useRouter();
  const favs = useFavourites();
  const recents = useRecents();
  const { resolvedTheme, setTheme } = useTheme();
  const [query, setQuery] = useState("");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setPaletteOpen(!open);
      } else if (e.key === "/" && !open) {
        const t = e.target as HTMLElement;
        if (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName)) return;
        e.preventDefault();
        setPaletteOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const go = (href: string) => {
    setPaletteOpen(false);
    setQuery("");
    router.push(href);
  };

  const item = "flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-ink-2 aria-selected:bg-surface-2 aria-selected:text-ink";
  const group = "px-2 pb-1 [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pb-1.5 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-muted";

  return (
    <Command.Dialog
      open={isOpen}
      onOpenChange={(v) => {
        setPaletteOpen(v);
        if (!v) setQuery("");
      }}
      label="Search tools and commands"
      overlayClassName="fixed inset-0 z-[70] bg-black/30 backdrop-blur-[2px]"
      contentClassName="fixed left-1/2 top-[12vh] z-[71] w-[min(640px,calc(100vw-24px))] -translate-x-1/2 overflow-hidden rounded-2xl border border-line bg-surface shadow-lift animate-fade-up"
      loop
      filter={paletteFilter}
    >
      <div className="flex items-center gap-3 border-b border-line px-4">
        <Search className="size-4 text-muted" aria-hidden="true" />
        <Command.Input
          value={query}
          onValueChange={setQuery}
          placeholder="Search 45+ tools or type a command…"
          className="h-14 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-muted"
        />
        <Kbd>Esc</Kbd>
      </div>
      <Command.List className="max-h-[min(60vh,480px)] overflow-y-auto overscroll-contain pb-2">
        <Command.Empty className="px-6 py-10 text-center text-sm text-muted">No tools match “{query}”. Try “merge”, “mp3” or “compress”.</Command.Empty>

        {!query && recents.length > 0 && (
          <Command.Group heading="Recently used" className={group}>
            {recents.map((s) => {
              const t = TOOL_MAP.get(s)!;
              return (
                <Command.Item key={`r-${s}`} value={`recent ${t.name}`} onSelect={() => go(`/tools/${s}`)} className={item}>
                  <History className="size-4 text-muted" aria-hidden="true" />
                  {t.name}
                </Command.Item>
              );
            })}
          </Command.Group>
        )}
        {!query && favs.length > 0 && (
          <Command.Group heading="Favourites" className={group}>
            {favs.map((s) => {
              const t = TOOL_MAP.get(s)!;
              return (
                <Command.Item key={`f-${s}`} value={`favourite ${t.name}`} onSelect={() => go(`/tools/${s}`)} className={item}>
                  <Star className="size-4 fill-current text-amber-500" aria-hidden="true" />
                  {t.name}
                </Command.Item>
              );
            })}
          </Command.Group>
        )}

        {CATEGORIES.map((c) => (
          <Command.Group key={c.id} heading={c.name} className={group}>
            {TOOLS.filter((t) => t.category === c.id).map((t) => (
              <Command.Item key={t.slug} value={t.name} keywords={[...t.keywords, t.short]} onSelect={() => go(`/tools/${t.slug}`)} className={item}>
                <ToolIcon name={t.icon} category={t.category} size="sm" />
                <span className="flex-1 truncate">
                  <span className="text-ink">{t.name}</span>
                  <span className="ml-2 text-muted">{t.short}</span>
                </span>
              </Command.Item>
            ))}
          </Command.Group>
        ))}

        <Command.Group heading="Navigation & settings" className={group}>
          <Command.Item value="home landing" onSelect={() => go("/")} className={item}>
            <Home className="size-4 text-muted" aria-hidden="true" /> Home
          </Command.Item>
          <Command.Item value="all tools" onSelect={() => go("/tools")} className={item}>
            <Search className="size-4 text-muted" aria-hidden="true" /> All tools
          </Command.Item>
          <Command.Item
            value="toggle theme dark light mode"
            onSelect={() => {
              setTheme(resolvedTheme === "dark" ? "light" : "dark");
              setPaletteOpen(false);
            }}
            className={item}
          >
            {resolvedTheme === "dark" ? <Sun className="size-4 text-muted" aria-hidden="true" /> : <Moon className="size-4 text-muted" aria-hidden="true" />}
            Switch to {resolvedTheme === "dark" ? "light" : "dark"} mode
          </Command.Item>
          <Command.Item value="privacy policy" onSelect={() => go("/privacy")} className={item}>
            <ShieldCheck className="size-4 text-muted" aria-hidden="true" /> Privacy policy
          </Command.Item>
          <Command.Item value="terms of use" onSelect={() => go("/terms")} className={item}>
            <FileText className="size-4 text-muted" aria-hidden="true" /> Terms of use
          </Command.Item>
        </Command.Group>
      </Command.List>
      <div className="flex items-center justify-between border-t border-line px-4 py-2.5 text-[12px] text-muted">
        <span className="flex items-center gap-1.5">
          <Kbd>↑</Kbd>
          <Kbd>↓</Kbd> navigate <Kbd className="ml-2">↵</Kbd> open
        </span>
        <span className="flex items-center gap-1.5">
          <Kbd>Ctrl</Kbd>
          <Kbd>K</Kbd> toggle
        </span>
      </div>
    </Command.Dialog>
  );
}
