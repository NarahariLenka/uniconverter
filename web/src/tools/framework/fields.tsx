"use client";
import { useId } from "react";
import type { FieldDef, Opts } from "./types";
import { cn } from "@/lib/utils";

const inputCls =
  "h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink outline-none transition-colors placeholder:text-muted focus:border-line-strong disabled:opacity-60";

export function defaultsOf(fields: FieldDef[] = []): Opts {
  return Object.fromEntries(fields.map((f) => [f.key, f.default]));
}

export function Fields({ fields, value, onChange, disabled }: { fields: FieldDef[]; value: Opts; onChange: (o: Opts) => void; disabled?: boolean }) {
  const visible = fields.filter((f) => !f.showIf || f.showIf(value));
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-5">
      {visible.map((f) => (
        <Field key={f.key} f={f} value={value} onChange={onChange} disabled={disabled} />
      ))}
    </div>
  );
}

function Field({ f, value, onChange, disabled }: { f: FieldDef; value: Opts; onChange: (o: Opts) => void; disabled?: boolean }) {
  const id = useId();
  const set = (v: string | number | boolean) => onChange({ ...value, [f.key]: v });
  const v = value[f.key];
  const help = f.help ? <p id={`${id}-help`} className="mt-1.5 text-[12px] leading-relaxed text-muted">{f.help}</p> : null;
  const describedBy = f.help ? `${id}-help` : undefined;
  const span = f.half ? "col-span-2 sm:col-span-1" : "col-span-2";

  if (f.type === "checkbox") {
    return (
      <div className={span}>
        <label htmlFor={id} className="flex cursor-pointer items-start gap-3 text-sm text-ink">
          <input id={id} type="checkbox" className="mt-0.5 size-4 rounded" checked={Boolean(v)} onChange={(e) => set(e.target.checked)} disabled={disabled} aria-describedby={describedBy} />
          <span>{f.label}</span>
        </label>
        {help && <div className="pl-7">{help}</div>}
      </div>
    );
  }

  const label = (
    <label htmlFor={id} className="mb-1.5 flex items-center justify-between text-[13px] font-medium text-ink-2">
      <span>{f.label}</span>
      {f.type === "range" && <span className="font-mono text-[12px] text-muted tabular-nums">{f.format ? f.format(Number(v)) : String(v)}</span>}
    </label>
  );

  if (f.type === "segmented") {
    return (
      <fieldset className={span} disabled={disabled}>
        <legend className="mb-1.5 text-[13px] font-medium text-ink-2">{f.label}</legend>
        <div className="flex flex-wrap gap-1 rounded-xl border border-line bg-surface-2 p-1" role="radiogroup" aria-label={f.label}>
          {f.options.map((o) => (
            <label
              key={o.value}
              className={cn(
                "flex-1 cursor-pointer whitespace-nowrap rounded-lg px-3 py-1.5 text-center text-[13px] font-medium transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-[var(--ring)]",
                v === o.value ? "bg-surface text-ink shadow-soft" : "text-muted hover:text-ink",
              )}
            >
              <input type="radio" className="sr-only" name={id} value={o.value} checked={v === o.value} onChange={() => set(o.value)} />
              {o.label}
            </label>
          ))}
        </div>
        {help}
      </fieldset>
    );
  }

  return (
    <div className={span}>
      {label}
      {f.type === "select" && (
        <select id={id} className={inputCls} value={String(v)} onChange={(e) => set(e.target.value)} disabled={disabled} aria-describedby={describedBy}>
          {f.options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      )}
      {f.type === "number" && (
        <div className="relative">
          <input
            id={id}
            type="number"
            inputMode="decimal"
            className={cn(inputCls, f.unit && "pr-12")}
            min={f.min}
            max={f.max}
            step={f.step ?? 1}
            value={Number.isFinite(Number(v)) ? Number(v) : ""}
            onChange={(e) => set(e.target.value === "" ? NaN : Number(e.target.value))}
            disabled={disabled}
            aria-describedby={describedBy}
          />
          {f.unit && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[12px] text-muted">{f.unit}</span>}
        </div>
      )}
      {f.type === "range" && (
        <input id={id} type="range" className="h-10 w-full" min={f.min} max={f.max} step={f.step ?? 1} value={Number(v)} onChange={(e) => set(Number(e.target.value))} disabled={disabled} aria-describedby={describedBy} />
      )}
      {(f.type === "text" || f.type === "password") && (
        <input
          id={id}
          type={f.type}
          className={inputCls}
          value={String(v)}
          placeholder={f.placeholder}
          maxLength={f.maxLength ?? 500}
          autoComplete={f.autoComplete ?? (f.type === "password" ? "new-password" : "off")}
          spellCheck={false}
          onChange={(e) => set(e.target.value)}
          disabled={disabled}
          aria-describedby={describedBy}
        />
      )}
      {f.type === "textarea" && (
        <textarea
          id={id}
          className={cn(inputCls, "h-24 resize-y py-2")}
          value={String(v)}
          placeholder={f.placeholder}
          maxLength={f.maxLength ?? 2000}
          onChange={(e) => set(e.target.value)}
          disabled={disabled}
          aria-describedby={describedBy}
        />
      )}
      {f.type === "color" && (
        <div className="flex items-center gap-2">
          <input id={id} type="color" className="h-10 w-14 cursor-pointer rounded-xl border border-line bg-surface p-1" value={String(v)} onChange={(e) => set(e.target.value)} disabled={disabled} aria-describedby={describedBy} />
          <span className="font-mono text-[12px] uppercase text-muted">{String(v)}</span>
        </div>
      )}
      {help}
    </div>
  );
}
