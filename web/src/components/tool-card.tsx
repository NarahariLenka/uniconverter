"use client";
import Link from "next/link";
import { Star, Cloud, MonitorSmartphone } from "lucide-react";
import type { Tool } from "@/lib/tools/registry";
import { ToolIcon } from "@/components/tool-icon";
import { toggleFavourite } from "@/lib/store";
import { cn } from "@/lib/utils";

export function ToolCard({ tool, favourite }: { tool: Tool; favourite: boolean }) {
  return (
    <div className="group relative flex h-full flex-col rounded-2xl border border-line bg-surface p-5 shadow-soft transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:border-line-strong hover:shadow-lift">
      <div className="flex items-start justify-between gap-3">
        <ToolIcon name={tool.icon} category={tool.category} />
        <button
          type="button"
          onClick={() => toggleFavourite(tool.slug)}
          className={cn(
            "relative z-10 -mr-1.5 -mt-1.5 rounded-lg p-1.5 transition-[color,opacity] hover:bg-surface-2",
            favourite ? "text-amber-500" : "text-muted opacity-60 group-hover:opacity-100 focus-visible:opacity-100",
          )}
          aria-pressed={favourite}
          aria-label={favourite ? `Remove ${tool.name} from favourites` : `Add ${tool.name} to favourites`}
        >
          <Star className={cn("size-4", favourite && "fill-current")} />
        </button>
      </div>
      <h3 className="mt-4 text-[15px] font-semibold tracking-tight text-ink">
        <Link href={`/tools/${tool.slug}`} className="after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none">
          {tool.name}
        </Link>
      </h3>
      <p className="mt-1 flex-1 text-[13.5px] leading-relaxed text-muted">{tool.short}</p>
      <p className="mt-4 flex items-center gap-1.5 text-[11.5px] font-medium text-muted">
        {tool.runtime === "browser" ? (
          <>
            <MonitorSmartphone className="size-3.5" aria-hidden="true" /> Runs in your browser
          </>
        ) : (
          <>
            <Cloud className="size-3.5" aria-hidden="true" /> Secure server processing
          </>
        )}
      </p>
    </div>
  );
}
