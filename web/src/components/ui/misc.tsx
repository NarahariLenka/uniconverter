import * as React from "react";
import { cn } from "@/lib/utils";

export function Badge({ className, tone = "neutral", children }: { className?: string; tone?: "neutral" | "brand" | "success" | "warning" | "danger"; children: React.ReactNode }) {
  const tones = {
    neutral: "bg-surface-2 text-ink-2 border-line",
    brand: "bg-brand-soft text-brand border-brand/20",
    success: "bg-success/10 text-success border-success/20",
    warning: "bg-warning/10 text-warning border-warning/25",
    danger: "bg-danger/10 text-danger border-danger/20",
  };
  return <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11.5px] font-medium", tones[tone], className)}>{children}</span>;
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
      className={cn("relative h-1.5 w-full overflow-hidden rounded-full bg-surface-2", className)}
    >
      {pct === null ? (
        <div className="absolute inset-y-0 w-1/3 animate-indeterminate rounded-full bg-brand" />
      ) : (
        <div className="h-full rounded-full bg-brand transition-[width] duration-300 ease-out" style={{ width: `${pct}%` }} />
      )}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton rounded-xl", className)} aria-hidden="true" />;
}

export function Kbd({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <kbd className={cn("inline-flex h-5 min-w-5 items-center justify-center rounded-md border border-line bg-surface-2 px-1.5 font-mono text-[11px] font-medium text-muted", className)}>
      {children}
    </kbd>
  );
}

export function Callout({ tone = "neutral", title, children, icon }: { tone?: "neutral" | "warning" | "danger" | "success"; title?: string; children: React.ReactNode; icon?: React.ReactNode }) {
  const tones = {
    neutral: "border-line bg-surface-2/60",
    warning: "border-warning/30 bg-warning/[0.07]",
    danger: "border-danger/30 bg-danger/[0.06]",
    success: "border-success/30 bg-success/[0.07]",
  };
  return (
    <div className={cn("flex gap-3 rounded-2xl border p-4 text-sm", tones[tone])} role={tone === "danger" ? "alert" : undefined}>
      {icon && <div className="mt-0.5 shrink-0">{icon}</div>}
      <div className="min-w-0 space-y-1">
        {title && <p className="font-medium text-ink">{title}</p>}
        <div className="text-ink-2 [&_a]:underline [&_a]:underline-offset-2">{children}</div>
      </div>
    </div>
  );
}
