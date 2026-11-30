"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { UploadCloud, ShieldCheck, Cloud } from "lucide-react";
import { sniffFile, type FileKind, MB } from "@/lib/files";
import { toast } from "@/components/toaster";
import { cn } from "@/lib/utils";

export interface DropzoneProps {
  accept: FileKind[];
  acceptAttr: string;
  acceptLabel: string;
  multiple: boolean;
  maxSizeMB: number;
  maxFiles: number;
  existing: number;
  onFiles: (files: File[]) => void;
  compact?: boolean;
  server?: boolean;
  extensions?: string[];
  disabled?: boolean;
}

function extOf(name: string) {
  const i = name.lastIndexOf(".");
  return i >= 0 ? name.slice(i + 1).toLowerCase() : "";
}

/** Validates files by their real content (magic bytes), size and count. */
export async function validateFiles(
  files: File[],
  o: Pick<DropzoneProps, "accept" | "maxSizeMB" | "maxFiles" | "existing" | "multiple" | "extensions">,
): Promise<{ ok: File[]; errors: string[] }> {
  const ok: File[] = [];
  const errors: string[] = [];
  const room = o.multiple ? o.maxFiles - o.existing : 1;
  if (files.length > room) errors.push(o.multiple ? `You can add up to ${o.maxFiles} files — ${files.length - Math.max(room, 0)} were skipped.` : "This tool works on one file at a time; only the first file was used.");
  for (const f of files.slice(0, Math.max(room, 0))) {
    if (f.size === 0) {
      errors.push(`“${f.name}” is empty.`);
      continue;
    }
    if (f.size > o.maxSizeMB * MB) {
      errors.push(`“${f.name}” is larger than ${o.maxSizeMB} MB.`);
      continue;
    }
    const kind = await sniffFile(f);
    const extOk = !o.extensions || o.extensions.includes(extOf(f.name));
    if (!o.accept.includes(kind) || !extOk) {
      errors.push(`“${f.name}” is not a supported file type${kind !== "unknown" && kind !== "text" ? ` (detected ${kind.toUpperCase()})` : ""}.`);
      continue;
    }
    ok.push(f);
  }
  return { ok, errors };
}

export function Dropzone(p: DropzoneProps) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);

  const handle = useCallback(
    async (list: FileList | File[] | null) => {
      if (!list || !list.length || p.disabled) return;
      setBusy(true);
      try {
        const { ok, errors } = await validateFiles(Array.from(list), p);
        if (errors.length) toast("error", errors.length === 1 ? "A file was not added" : `${errors.length} files were not added`, errors.slice(0, 3).join(" "));
        if (ok.length) p.onFiles(ok);
      } finally {
        setBusy(false);
      }
    },
    [p],
  );

  // Paste files from the clipboard (screenshots, copied files).
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files ?? []);
      if (files.length) {
        e.preventDefault();
        handle(files);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [handle]);

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!p.disabled) setOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        handle(e.dataTransfer.files);
      }}
      className={cn(
        "relative rounded-3xl border-2 border-dashed text-center transition-[border-color,background-color] duration-200",
        over ? "border-brand bg-brand-soft/60" : "border-line-strong bg-surface hover:border-ink/30",
        p.compact ? "px-4 py-5" : "px-6 py-12 sm:py-16",
        p.disabled && "pointer-events-none opacity-60",
      )}
    >
      <input
        ref={input}
        type="file"
        className="sr-only"
        accept={p.acceptAttr}
        multiple={p.multiple}
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          handle(e.target.files);
          e.target.value = "";
        }}
      />
      {p.compact ? (
        <button type="button" onClick={() => input.current?.click()} className="inline-flex items-center gap-2 text-sm font-medium text-ink-2 hover:text-ink" disabled={busy}>
          <UploadCloud className="size-4" aria-hidden="true" /> Add more files <span className="text-muted">or drop them here</span>
        </button>
      ) : (
        <>
          <span className={cn("mx-auto flex size-14 items-center justify-center rounded-2xl bg-surface-2 text-ink-2 transition-transform duration-300", over && "-translate-y-1 scale-105 text-brand")}>
            <UploadCloud className="size-7" strokeWidth={1.6} aria-hidden="true" />
          </span>
          <p className="mt-5 text-lg font-semibold tracking-tight text-ink">{over ? "Release to add" : p.multiple ? "Drop files here" : "Drop a file here"}</p>
          <p className="mt-1 text-sm text-muted">
            or{" "}
            <button type="button" onClick={() => input.current?.click()} className="font-medium text-brand underline-offset-2 hover:underline" disabled={busy}>
              browse your device
            </button>{" "}
            · paste with Ctrl+V
          </p>
          <p className="mt-4 text-[12.5px] text-muted">
            {p.acceptLabel} · up to {p.maxSizeMB >= 1024 ? `${p.maxSizeMB / 1024} GB` : `${p.maxSizeMB} MB`}
            {p.multiple ? " each" : ""}
          </p>
          <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-3 py-1 text-[12px] font-medium text-ink-2">
            {p.server ? (
              <>
                <Cloud className="size-3.5 text-sky-500" aria-hidden="true" /> Uploaded over HTTPS · deleted right after conversion
              </>
            ) : (
              <>
                <ShieldCheck className="size-3.5 text-success" aria-hidden="true" /> Processed on your device · never uploaded
              </>
            )}
          </p>
        </>
      )}
      {busy && <span className="sr-only" role="status">Checking files…</span>}
    </div>
  );
}
