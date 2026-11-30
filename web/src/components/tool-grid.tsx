"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { Search, Star, X, History, SearchX } from "lucide-react";
import { CATEGORIES, TOOLS, TOOL_MAP, searchTools, type CategoryId } from "@/lib/tools/registry";
import { useFavourites, useRecents, clearRecents } from "@/lib/store";
import { ToolCard } from "@/components/tool-card";
import { ToolIcon } from "@/components/tool-icon";
import { cn } from "@/lib/utils";

type Filter = CategoryId | "all" | "favourites";

export function ToolGrid({ initialCategory = "all", showRecents = true, heading = true }: { initialCategory?: Filter; showRecents?: boolean; heading?: boolean }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>(initialCategory);
  const favs = useFavourites();
  const recents = useRecents();

  const results = useMemo(() => {
    const base = filter === "all" ? TOOLS : filter === "favourites" ? TOOLS.filter((t) => favs.includes(t.slug)) : TOOLS.filter((t) => t.category === filter);
    return searchTools(query, base);
  }, [query, filter, favs]);

  const chips: { id: Filter; label: string; count: number }[] = [
    { id: "all", label: "All tools", count: TOOLS.length },
    ...CATEGORIES.map((c) => ({ id: c.id as Filter, label: c.name, count: TOOLS.filter((t) => t.category === c.id).length })),
    { id: "favourites", label: "Favourites", count: favs.length },
  ];

  return (
    <section aria-labelledby={heading ? "tools-heading" : undefined} className="space-y-6">
      {showRecents && recents.length > 0 && (
        <div className="flex flex-wrap items-center gap-2" aria-label="Recently used tools">
          <span className="mr-1 flex items-center gap-1.5 text-[12.5px] font-medium text-muted">
            <History className="size-3.5" aria-hidden="true" /> Recent
          </span>
          {recents.map((s) => {
            const t = TOOL_MAP.get(s)!;
            return (
              <Link key={s} href={`/tools/${s}`} className="flex items-center gap-2 rounded-full border border-line bg-surface py-1 pl-1 pr-3 text-[13px] text-ink-2 transition-colors hover:border-line-strong hover:text-ink">
                <ToolIcon name={t.icon} category={t.category} size="sm" className="size-6 rounded-full" />
                {t.name}
              </Link>
            );
          })}
          <button type="button" onClick={clearRecents} className="text-[12px] text-muted underline-offset-2 hover:text-ink hover:underline">
            Clear
          </button>
        </div>
      )}

      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        {heading && (
          <h2 id="tools-heading" className="text-2xl font-semibold tracking-tight text-ink">
            Every tool, one place
          </h2>
        )}
        <div className="relative w-full lg:max-w-sm">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter tools — e.g. compress, mp3, heic"
            aria-label="Filter tools"
            className="h-11 w-full rounded-xl border border-line bg-surface pl-10 pr-10 text-sm text-ink shadow-soft outline-none transition-colors placeholder:text-muted focus:border-line-strong"
          />
          {query && (
            <button type="button" onClick={() => setQuery("")} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted hover:text-ink" aria-label="Clear filter">
              <X className="size-4" />
            </button>
          )}
        </div>
      </div>

      <div role="group" aria-label="Tool categories" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
        {chips.map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={filter === c.id}
            onClick={() => setFilter(c.id)}
            className={cn(
              "flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition-colors",
              filter === c.id ? "border-ink bg-ink text-bg" : "border-line bg-surface text-ink-2 hover:border-line-strong hover:text-ink",
            )}
          >
            {c.id === "favourites" && <Star className={cn("size-3.5", filter === c.id ? "fill-current" : "")} aria-hidden="true" />}
            {c.label}
            <span className={cn("text-[11px] tabular-nums", filter === c.id ? "text-bg/70" : "text-muted")}>{c.count}</span>
          </button>
        ))}
      </div>

      {results.length > 0 ? (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {results.map((t) => (
            <li key={t.slug}>
              <ToolCard tool={t} favourite={favs.includes(t.slug)} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex flex-col items-center rounded-3xl border border-dashed border-line-strong px-6 py-16 text-center">
          {filter === "favourites" && !query ? (
            <>
              <span className="flex size-12 items-center justify-center rounded-2xl bg-amber-500/10 text-amber-500">
                <Star className="size-6" aria-hidden="true" />
              </span>
              <p className="mt-4 font-medium text-ink">No favourites yet</p>
              <p className="mt-1 max-w-sm text-sm text-muted">Tap the star on any tool to pin it here. Favourites are saved on this device only.</p>
              <button type="button" onClick={() => setFilter("all")} className="mt-5 text-sm font-medium text-brand hover:underline">
                Browse all tools
              </button>
            </>
          ) : (
            <>
              <span className="flex size-12 items-center justify-center rounded-2xl bg-surface-2 text-muted">
                <SearchX className="size-6" aria-hidden="true" />
              </span>
              <p className="mt-4 font-medium text-ink">No tools match “{query}”</p>
              <p className="mt-1 max-w-sm text-sm text-muted">Try a format (pdf, mp3, heic) or an action (merge, compress, trim).</p>
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setFilter("all");
                }}
                className="mt-5 text-sm font-medium text-brand hover:underline"
              >
                Reset filters
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
}
