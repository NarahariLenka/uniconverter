"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { UploadCloud } from "@/components/icons";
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
  if (files.length > room) errors.push(o.multiple ? `You can add up to ${o.maxFiles} files; ${files.length - Math.max(room, 0)} were skipped.` : "This tool works on one file at a time; only the first file was used.");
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
        "relative rounded-lg border border-dashed text-center transition-colors duration-150",
        over ? "border-ink bg-surface-2" : "border-line-strong bg-surface",
        p.compact ? "px-4 py-4" : "px-5 py-10 sm:py-12",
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
        <button type="button" onClick={() => input.current?.click()} className="inline-flex items-center gap-2 text-sm text-ink-2 hover:text-ink" disabled={busy}>
          <UploadCloud className="size-4" /> <span className="font-medium underline">Add more files</span> <span className="text-muted">or drop them here</span>
        </button>
      ) : (
        <>
          <UploadCloud className="mx-auto size-6 text-muted" />
          <p className="mt-3 text-base font-medium text-ink">{over ? "Release to add the files" : p.multiple ? "Drop files here" : "Drop a file here"}</p>
          <button
            type="button"
            onClick={() => input.current?.click()}
            className="mt-3 inline-flex h-10 items-center rounded-md border border-line-strong bg-bg px-4 text-sm font-medium text-ink transition-colors hover:bg-surface-2"
            disabled={busy}
          >
            {p.multiple ? "Choose files" : "Choose a file"}
          </button>
          <p className="mt-4 text-[13px] text-muted">
            {p.acceptLabel}, up to {p.maxSizeMB >= 1024 ? `${p.maxSizeMB / 1024} GB` : `${p.maxSizeMB} MB`}
            {p.multiple ? " each" : ""}. You can also paste with Ctrl+V.
          </p>
          <p className="mt-1 text-[13px] text-muted">
            {p.server ? "Sent to our server over HTTPS and deleted after conversion." : "Processed in your browser. Files are not uploaded."}
          </p>
        </>
      )}
      {busy && <span className="sr-only" role="status">Checking files…</span>}
    </div>
  );
}
