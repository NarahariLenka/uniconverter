"use client";
import { useId, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, CornerDownLeft } from "lucide-react";
import { searchTools } from "@/lib/tools/registry";
import { ToolIcon } from "@/components/tool-icon";
import { cn } from "@/lib/utils";

/** Accessible combobox that searches every tool. */
export function HeroSearch() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);
  const listId = useId();
  const results = useMemo(() => (q.trim() ? searchTools(q).slice(0, 6) : []), [q]);
  const show = open && results.length > 0;

  const go = (slug: string) => router.push(`/tools/${slug}`);

  return (
    <div className="relative text-left">
      <div className="flex h-14 items-center gap-3 rounded-2xl border border-line bg-surface px-4 shadow-lift focus-within:border-line-strong">
        <Search className="size-5 text-muted" aria-hidden="true" />
        <input
          type="text"
          role="combobox"
          aria-expanded={show}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={show ? `${listId}-${active}` : undefined}
          aria-label="Search for a tool"
          placeholder="What do you need to do? Try “pdf to word”"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setActive(0);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onKeyDown={(e) => {
            if (!results.length) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => (a + 1) % results.length);
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => (a - 1 + results.length) % results.length);
            } else if (e.key === "Enter") {
              e.preventDefault();
              go(results[active].slug);
            } else if (e.key === "Escape") setOpen(false);
          }}
          className="h-full flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-muted"
        />
        <span className="hidden items-center gap-1 text-[12px] text-muted sm:flex" aria-hidden="true">
          <CornerDownLeft className="size-3.5" /> to open
        </span>
      </div>
      {show && (
        <ul id={listId} role="listbox" aria-label="Matching tools" className="absolute inset-x-0 top-[calc(100%+8px)] z-20 animate-fade-up overflow-hidden rounded-2xl border border-line bg-surface p-1.5 shadow-lift">
          {results.map((t, i) => (
            <li
              key={t.slug}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                go(t.slug);
              }}
              onMouseEnter={() => setActive(i)}
              className={cn("flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5", i === active && "bg-surface-2")}
            >
              <ToolIcon name={t.icon} category={t.category} size="sm" />
              <span className="min-w-0">
                <span className="block text-sm font-medium text-ink">{t.name}</span>
                <span className="block truncate text-[12.5px] text-muted">{t.short}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
