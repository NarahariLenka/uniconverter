"use client";
import { useState } from "react";
import Link from "next/link";
import { CATEGORIES, TOOLS, TOOL_MAP, type CategoryId } from "@/lib/tools/registry";
import { useFavourites, useRecents, clearRecents, toggleFavourite } from "@/lib/store";
import { Star } from "@/components/icons";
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

function FavStar({ slug, name, on }: { slug: string; name: string; on: boolean }) {
  return (
    <button
      type="button"
      onClick={() => toggleFavourite(slug)}
      className={cn("relative z-10 inline-flex size-8 shrink-0 items-center justify-center rounded transition-colors hover:bg-surface-2", on ? "text-brand" : "text-muted hover:text-ink")}
      aria-pressed={on}
      aria-label={on ? `Remove ${name} from favourites` : `Add ${name} to favourites`}
    >
      <Star className={cn("size-4", on && "fill-current")} />
    </button>
  );
}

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
    <div className="space-y-10">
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
        const index = String(CATEGORIES.findIndex((x) => x.id === c.id) + 1).padStart(2, "0");
        return (
          <section key={c.id} aria-labelledby={`cat-${c.id}`} className="grid gap-x-10 gap-y-3 border-t border-ink pt-4 md:grid-cols-[220px_1fr]">
            <div>
              <p className="font-mono text-xs text-brand">{index}</p>
              <CatHeading id={`cat-${c.id}`} className="mt-1 text-lg font-bold tracking-tight text-ink">
                <Link href={`/category/${c.id}`} className="hover:underline">
                  {c.name}
                </Link>
              </CatHeading>
              <p className="mt-1 text-sm text-muted">{c.blurb}</p>
              <p className="mt-2 font-mono text-xs text-muted">{tools.length} tools</p>
            </div>
            <ul className="grid sm:grid-cols-2 sm:gap-x-8">
              {tools.map((t) => (
                <li key={t.slug} className="group relative flex items-start gap-2 border-b border-line py-2.5">
                  <div className="min-w-0 flex-1">
                    <Link href={`/tools/${t.slug}`} className="text-[15px] font-semibold text-ink after:absolute after:inset-0 group-hover:text-brand">
                      {t.name}
                    </Link>
                    <p className="text-[13.5px] leading-snug text-muted">
                      {t.short}
                      {t.runtime === "server" && <span className="ml-1.5 font-mono text-[11px] uppercase tracking-wide text-ink-2">server</span>}
                    </p>
                  </div>
                  <FavStar slug={t.slug} name={t.name} on={favs.includes(t.slug)} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
