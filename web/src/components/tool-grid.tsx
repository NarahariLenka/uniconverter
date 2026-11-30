"use client";
import { useState } from "react";
import Link from "next/link";
import { CATEGORIES, TOOLS, TOOL_MAP, type CategoryId } from "@/lib/tools/registry";
import { useFavourites, useRecents, clearRecents } from "@/lib/store";
import { ToolCard } from "@/components/tool-card";
import { cn } from "@/lib/utils";

type Filter = CategoryId | "all" | "favourites";

/** Recently used tools as a compact line of links. Renders nothing when empty. */
export function RecentTools() {
  const recents = useRecents();
  if (!recents.length) return null;
  return (
    <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1.5 text-sm">
      <span className="text-muted">Recently used:</span>
      {recents.map((s) => (
        <Link key={s} href={`/tools/${s}`} className="text-ink-2 underline decoration-line-strong hover:text-ink hover:decoration-current">
          {TOOL_MAP.get(s)!.name}
        </Link>
      ))}
      <button type="button" onClick={clearRecents} className="text-muted hover:text-ink">
        Clear
      </button>
    </div>
  );
}

const grid = "grid gap-2 sm:grid-cols-2 lg:grid-cols-3";

/** The full directory, grouped by category. Optional filter buttons (no free-text input: search lives in the header). */
export function ToolDirectory({ initialFilter = "all", showFilters = true, level = 2 }: { initialFilter?: Filter; showFilters?: boolean; level?: 2 | 3 }) {
  const CatHeading = `h${level}` as "h2";
  const [filter, setFilter] = useState<Filter>(initialFilter);
  const favs = useFavourites();

  const options: { id: Filter; label: string; count: number }[] = [
    { id: "all", label: "All", count: TOOLS.length },
    ...CATEGORIES.map((c) => ({ id: c.id as Filter, label: c.name, count: TOOLS.filter((t) => t.category === c.id).length })),
    { id: "favourites", label: "Favourites", count: favs.length },
  ];

  const categories = filter === "all" ? CATEGORIES : filter === "favourites" ? [] : CATEGORIES.filter((c) => c.id === filter);

  return (
    <div className="space-y-8">
      {showFilters && (
        <div role="group" aria-label="Show tools" className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
          {options.map((o) => (
            <button
              key={o.id}
              type="button"
              aria-pressed={filter === o.id}
              onClick={() => setFilter(o.id)}
              className={cn(
                "flex shrink-0 items-center gap-1.5 rounded border px-3 py-1.5 text-sm transition-colors",
                filter === o.id ? "border-ink bg-ink text-bg" : "border-line bg-surface text-ink-2 hover:border-line-strong hover:text-ink",
              )}
            >
              {o.label}
              <span className={cn("text-xs tabular-nums", filter === o.id ? "text-bg/75" : "text-muted")}>{o.count}</span>
            </button>
          ))}
        </div>
      )}

      {filter === "favourites" &&
        (favs.length ? (
          <ul className={grid} aria-label="Favourite tools">
            {favs.map((s) => (
              <li key={s}>
                <ToolCard tool={TOOL_MAP.get(s)!} favourite headingLevel={2} />
              </li>
            ))}
          </ul>
        ) : (
          <div className="rounded-md border border-dashed border-line-strong px-6 py-10 text-center">
            <p className="font-medium text-ink">No favourites yet</p>
            <p className="mx-auto mt-1 max-w-sm text-sm text-muted">Select the star next to a tool to keep it here. Favourites are stored in this browser only.</p>
            <button type="button" onClick={() => setFilter("all")} className="mt-4 text-sm font-medium text-brand underline">
              Show all tools
            </button>
          </div>
        ))}

      {categories.map((c) => {
        const tools = TOOLS.filter((t) => t.category === c.id);
        return (
          <section key={c.id} aria-labelledby={`cat-${c.id}`}>
            <div className="mb-3 flex items-baseline justify-between gap-4 border-b border-line pb-2">
              <CatHeading id={`cat-${c.id}`} className="text-base font-semibold text-ink">
                {c.name} <span className="ml-1 text-sm font-normal text-muted tabular-nums">{tools.length}</span>
              </CatHeading>
              <Link href={`/category/${c.id}`} className="hidden text-sm text-muted hover:text-ink sm:inline">
                {c.blurb.replace(/\.$/, "")}
              </Link>
            </div>
            <ul className={grid}>
              {tools.map((t) => (
                <li key={t.slug}>
                  <ToolCard tool={t} favourite={favs.includes(t.slug)} headingLevel={(level + 1) as 3 | 4} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
