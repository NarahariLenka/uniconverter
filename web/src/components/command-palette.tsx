"use client";
import { Command } from "cmdk";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { Search, Star, History } from "@/components/icons";
import { CATEGORIES, TOOLS, TOOL_MAP } from "@/lib/tools/registry";
import { useFavourites, useRecents } from "@/lib/store";
import { isPaletteOpen, setPaletteOpen, subscribePalette } from "@/lib/palette-store";
import { Kbd } from "@/components/ui/misc";

/** Word-based matching that prefers tool-name hits over loose fuzzy matches. */
function toolFilter(value: string, search: string, keywords?: string[]) {
  const terms = search.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!terms.length) return 1;
  const name = value.toLowerCase();
  const hay = `${name} ${(keywords ?? []).join(" ").toLowerCase()}`;
  if (!terms.every((t) => hay.includes(t))) return 0;
  if (terms.every((t) => name.includes(t))) return name.startsWith(terms[0]) ? 1 : 0.9;
  return 0.5;
}

/** Global search. Returns tools only. */
export function CommandPalette() {
  const isOpen = useSyncExternalStore(subscribePalette, isPaletteOpen, () => false);
  const router = useRouter();
  const favs = useFavourites();
  const recents = useRecents();
  const [query, setQuery] = useState("");

  const go = (slug: string) => {
    setPaletteOpen(false);
    setQuery("");
    router.push(`/tools/${slug}`);
  };

  const item = "flex cursor-pointer items-baseline gap-3 rounded px-3 py-2 text-sm text-ink-2 aria-selected:bg-surface-2 aria-selected:text-ink";
  const group =
    "px-2 pb-1 [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-muted";

  return (
    <Command.Dialog
      open={isOpen}
      onOpenChange={(v) => {
        setPaletteOpen(v);
        if (!v) setQuery("");
      }}
      label="Search tools"
      overlayClassName="fixed inset-0 z-[70] bg-black/40"
      contentClassName="fixed left-1/2 top-[10vh] z-[71] w-[min(600px,calc(100vw-24px))] -translate-x-1/2 overflow-hidden rounded-lg border border-line-strong bg-surface"
      loop
      filter={toolFilter}
    >
      <div className="flex items-center gap-3 border-b border-line px-4">
        <Search className="size-4 text-muted" />
        <Command.Input
          value={query}
          onValueChange={setQuery}
          placeholder={`Search ${TOOLS.length} tools, e.g. "merge pdf" or "mp3"`}
          className="h-12 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-muted"
        />
        <Kbd>Esc</Kbd>
      </div>
      <Command.List className="max-h-[min(60vh,460px)] overflow-y-auto overscroll-contain pb-2">
        <Command.Empty className="px-6 py-10 text-center text-sm text-muted">
          No tool matches &ldquo;{query}&rdquo;. Try a format such as pdf, mp3 or heic, or an action such as merge or compress.
        </Command.Empty>

        {!query && recents.length > 0 && (
          <Command.Group heading="Recently used" className={group}>
            {recents.map((s) => {
              const t = TOOL_MAP.get(s)!;
              return (
                <Command.Item key={`r-${s}`} value={`recent ${t.name}`} onSelect={() => go(s)} className={item}>
                  <History className="size-3.5 shrink-0 self-center text-muted" />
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
                <Command.Item key={`f-${s}`} value={`favourite ${t.name}`} onSelect={() => go(s)} className={item}>
                  <Star className="size-3.5 shrink-0 self-center text-muted" />
                  {t.name}
                </Command.Item>
              );
            })}
          </Command.Group>
        )}

        {CATEGORIES.map((c) => (
          <Command.Group key={c.id} heading={c.name} className={group}>
            {TOOLS.filter((t) => t.category === c.id).map((t) => (
              <Command.Item key={t.slug} value={t.name} keywords={[...t.keywords, t.short]} onSelect={() => go(t.slug)} className={item}>
                <span className="shrink-0 text-ink">{t.name}</span>
                <span className="truncate text-[13px] text-muted">{t.short}</span>
              </Command.Item>
            ))}
          </Command.Group>
        ))}
      </Command.List>
      <div className="flex items-center justify-between border-t border-line px-4 py-2 text-xs text-muted">
        <span className="flex items-center gap-1.5">
          <Kbd>↑</Kbd>
          <Kbd>↓</Kbd> to move, <Kbd>Enter</Kbd> to open
        </span>
        <span className="flex items-center gap-1.5">
          <Kbd>Ctrl</Kbd>
          <Kbd>K</Kbd>
        </span>
      </div>
    </Command.Dialog>
  );
}
