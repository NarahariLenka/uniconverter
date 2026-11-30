"use client";
import Link from "next/link";
import { TOOLS, TOOL_MAP } from "@/lib/tools/registry";
import { useFavourites } from "@/lib/store";
import { ToolCard } from "@/components/tool-card";

const grid = "grid gap-2 sm:grid-cols-2 lg:grid-cols-4";

function SectionHead({ id, title, children }: { id: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="mb-4 flex items-baseline justify-between gap-4">
      <h2 id={id} className="text-xl font-semibold tracking-tight text-ink">
        {title}
      </h2>
      {children}
    </div>
  );
}

export function PopularTools() {
  const favs = useFavourites();
  const popular = TOOLS.filter((t) => t.popular).slice(0, 8);
  return (
    <section aria-labelledby="popular-heading">
      <SectionHead id="popular-heading" title="Frequently used">
        <Link href="/tools" className="text-sm text-muted hover:text-ink">
          All tools
        </Link>
      </SectionHead>
      <ul className={grid}>
        {popular.map((t) => (
          <li key={t.slug}>
            <ToolCard tool={t} favourite={favs.includes(t.slug)} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Only shown once the visitor has starred something. */
export function FavouriteTools() {
  const favs = useFavourites();
  if (!favs.length) return null;
  return (
    <section aria-labelledby="favourites-heading">
      <SectionHead id="favourites-heading" title="Your favourites" />
      <ul className={grid}>
        {favs.map((s) => (
          <li key={s}>
            <ToolCard tool={TOOL_MAP.get(s)!} favourite />
          </li>
        ))}
      </ul>
    </section>
  );
}
