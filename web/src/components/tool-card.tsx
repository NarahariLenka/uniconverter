"use client";
import Link from "next/link";
import { Star } from "@/components/icons";
import type { Tool } from "@/lib/tools/registry";
import { toggleFavourite } from "@/lib/store";
import { cn } from "@/lib/utils";

/** One entry in the tool directory. The whole item is clickable; the star is a separate control. */
export function ToolCard({ tool, favourite, headingLevel = 3 }: { tool: Tool; favourite: boolean; headingLevel?: 2 | 3 | 4 }) {
  const Heading = `h${headingLevel}` as "h3";
  return (
    <div className="relative flex h-full items-start gap-2 rounded-md border border-line bg-surface px-3.5 py-3 transition-colors hover:border-line-strong">
      <div className="min-w-0 flex-1">
        <Heading className="text-[15px] font-medium leading-snug text-ink">
          <Link href={`/tools/${tool.slug}`} className="after:absolute after:inset-0 after:rounded-md focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-[var(--ring)]">
            {tool.name}
          </Link>
        </Heading>
        <p className="mt-0.5 text-[13.5px] leading-snug text-muted">{tool.short}</p>
        {tool.runtime === "server" && <p className="mt-1.5 text-xs text-muted">Processed on our server</p>}
      </div>
      <button
        type="button"
        onClick={() => toggleFavourite(tool.slug)}
        className={cn("relative z-10 -mr-1.5 -mt-1 inline-flex size-8 shrink-0 items-center justify-center rounded transition-colors hover:bg-surface-2", favourite ? "text-brand" : "text-muted hover:text-ink")}
        aria-pressed={favourite}
        aria-label={favourite ? `Remove ${tool.name} from favourites` : `Add ${tool.name} to favourites`}
      >
        <Star className={cn("size-4", favourite && "fill-current")} />
      </button>
    </div>
  );
}
