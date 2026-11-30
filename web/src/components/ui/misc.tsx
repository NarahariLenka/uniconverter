import * as React from "react";
import { cn } from "@/lib/utils";

export function Badge({ className, tone = "neutral", children }: { className?: string; tone?: "neutral" | "brand" | "success" | "warning" | "danger"; children: React.ReactNode }) {
  const tones = {
    neutral: "border-line-strong text-ink-2",
    brand: "border-brand/40 text-brand",
    success: "border-success/40 text-success",
    warning: "border-warning/40 text-warning",
    danger: "border-danger/40 text-danger",
  };
  return <span className={cn("inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-xs font-medium", tones[tone], className)}>{children}</span>;
}

export function Progress({ value, className, label }: { value: number | null; className?: string; label?: string }) {
  const pct = value === null ? null : Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <div
      role="progressbar"
      aria-label={label ?? "Progress"}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct ?? undefined}
      className={cn("relative h-1.5 w-full overflow-hidden rounded-sm bg-surface-2", className)}
    >
      {pct === null ? (
        <div className="absolute inset-y-0 w-1/3 animate-indeterminate bg-ink-2" />
      ) : (
        <div className="h-full bg-ink-2 transition-[width] duration-300 ease-out" style={{ width: `${pct}%` }} />
      )}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton rounded-md", className)} aria-hidden="true" />;
}

export function Kbd({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <kbd className={cn("inline-flex h-5 min-w-5 items-center justify-center rounded-sm border border-line bg-surface-2 px-1.5 font-mono text-[11px] text-muted", className)}>
      {children}
    </kbd>
  );
}

/** A plain bordered note. No coloured side stripes; tone only changes the border and title colour. */
export function Callout({ tone = "neutral", title, children, icon }: { tone?: "neutral" | "warning" | "danger" | "success"; title?: string; children: React.ReactNode; icon?: React.ReactNode }) {
  const tones = {
    neutral: "border-line",
    warning: "border-warning/45",
    danger: "border-danger/45",
    success: "border-success/45",
  };
  return (
    <div className={cn("flex gap-3 rounded-md border bg-surface p-4 text-sm", tones[tone])} role={tone === "danger" ? "alert" : undefined}>
      {icon && <div className="mt-0.5 shrink-0">{icon}</div>}
      <div className="min-w-0 space-y-1">
        {title && <p className="font-medium text-ink">{title}</p>}
        <div className="leading-relaxed text-ink-2 [&_a]:underline [&_a]:underline-offset-2">{children}</div>
      </div>
    </div>
  );
}
