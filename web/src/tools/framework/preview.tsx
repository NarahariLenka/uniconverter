"use client";
import { useEffect, useRef, useState } from "react";
import { FileText, Music, Film, FileImage, X, FileWarning } from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { openPdf, renderThumbnail } from "@/lib/pdf/render";
import { sniffFile } from "@/lib/files";
import { Skeleton } from "@/components/ui/misc";
import { cn } from "@/lib/utils";

/** Object URL that is revoked when the component unmounts or the blob changes. */
export function useObjectUrl(blob: Blob | null | undefined) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blob) return;
    const u = URL.createObjectURL(blob);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- syncing an external resource
    setUrl(u);
    return () => {
      URL.revokeObjectURL(u);
      setUrl(null);
    };
  }, [blob]);
  return url;
}

type Thumb = { state: "loading" } | { state: "image"; url: string; pages?: number } | { state: "icon"; kind: "pdf" | "audio" | "video" | "doc" | "image" | "error"; label?: string };

/** Small preview tile for a file in the queue. */
export function FileThumb({ file, className }: { file: Blob; className?: string }) {
  const [thumb, setThumb] = useState<Thumb>({ state: "loading" });
  useEffect(() => {
    let cancelled = false;
    let revoke: string | null = null;
    (async () => {
      const kind = await sniffFile(file);
      if (cancelled) return;
      if (["png", "jpeg", "gif", "webp", "bmp", "avif"].includes(kind)) {
        revoke = URL.createObjectURL(file);
        setThumb({ state: "image", url: revoke });
      } else if (kind === "pdf") {
        try {
          const doc = await openPdf(await file.arrayBuffer());
          const url = await renderThumbnail(doc, 1, 120);
          const pages = doc.numPages;
          await doc.loadingTask.destroy();
          revoke = url;
          if (!cancelled) setThumb({ state: "image", url, pages });
          else URL.revokeObjectURL(url);
        } catch (e) {
          if (!cancelled) setThumb({ state: "icon", kind: "error", label: (e as Error).message.includes("password") ? "Locked" : "Unreadable" });
        }
      } else if (kind === "heic") setThumb({ state: "icon", kind: "image", label: "HEIC" });
      else if (["mp3", "wav", "ogg", "flac", "aac"].includes(kind)) setThumb({ state: "icon", kind: "audio" });
      else if (["mp4", "webm", "avi"].includes(kind)) setThumb({ state: "icon", kind: file.type.startsWith("audio") ? "audio" : "video" });
      else setThumb({ state: "icon", kind: "doc" });
    })();
    return () => {
      cancelled = true;
      if (revoke) URL.revokeObjectURL(revoke);
    };
  }, [file]);

  const box = cn("relative flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-line bg-surface-2", className);
  if (thumb.state === "loading") return <Skeleton className={cn("size-14 shrink-0", className)} />;
  if (thumb.state === "image")
    return (
      <div className={box}>
        {/* eslint-disable-next-line @next/next/no-img-element -- local blob preview */}
        <img src={thumb.url} alt="" className="size-full object-cover" />
        {thumb.pages !== undefined && (
          <span className="absolute bottom-0.5 right-0.5 rounded-md bg-ink/80 px-1 text-[10px] font-medium text-bg tabular-nums">{thumb.pages}p</span>
        )}
      </div>
    );
  const Icon = thumb.kind === "audio" ? Music : thumb.kind === "video" ? Film : thumb.kind === "image" ? FileImage : thumb.kind === "error" ? FileWarning : FileText;
  return (
    <div className={box} title={thumb.label}>
      <Icon className={cn("size-6", thumb.kind === "error" ? "text-danger" : "text-muted")} aria-hidden="true" />
      {thumb.label && <span className="absolute bottom-0.5 text-[9px] font-semibold uppercase text-muted">{thumb.label}</span>}
    </div>
  );
}

/** Lazily rendered page thumbnail. */
export function PdfPageThumb({ doc, page, width = 160, className }: { doc: PDFDocumentProxy; page: number; width?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let created: string | null = null;
    let cancelled = false;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect();
          renderThumbnail(doc, page, width)
            .then((u) => {
              if (cancelled) URL.revokeObjectURL(u);
              else {
                created = u;
                setUrl(u);
              }
            })
            .catch(() => {});
        }
      },
      { rootMargin: "300px" },
    );
    io.observe(el);
    return () => {
      cancelled = true;
      io.disconnect();
      if (created) URL.revokeObjectURL(created);
    };
  }, [doc, page, width]);
  return (
    <div ref={ref} className={cn("flex aspect-[3/4] items-center justify-center overflow-hidden rounded-lg bg-white", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- local blob preview */}
      {url ? <img src={url} alt={`Page ${page}`} className="max-h-full max-w-full object-contain" draggable={false} /> : <Skeleton className="size-full rounded-none" />}
    </div>
  );
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      aria-label={title}
      className={cn(
        "m-auto max-h-[90dvh] w-[calc(100vw-24px)] overflow-hidden rounded-3xl border border-line bg-surface p-0 text-ink shadow-lift backdrop:bg-black/40 backdrop:backdrop-blur-[2px]",
        wide ? "max-w-5xl" : "max-w-2xl",
      )}
    >
      {open && (
        <div className="flex max-h-[90dvh] flex-col">
          <div className="flex items-center justify-between gap-4 border-b border-line px-5 py-3.5">
            <h2 className="truncate text-[15px] font-semibold">{title}</h2>
            <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-ink" aria-label="Close preview">
              <X className="size-5" />
            </button>
          </div>
          <div className="overflow-y-auto overscroll-contain p-5">{children}</div>
        </div>
      )}
    </dialog>
  );
}

/** Full preview of any supported blob. */
export function BlobPreview({ blob, name }: { blob: Blob; name: string }) {
  const [kind, setKind] = useState<string | null>(null);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const url = useObjectUrl(blob);

  useEffect(() => {
    let cancelled = false;
    let opened: PDFDocumentProxy | null = null;
    sniffFile(blob).then(async (k) => {
      if (cancelled) return;
      setKind(k);
      if (k === "pdf") {
        try {
          opened = await openPdf(await blob.arrayBuffer());
          if (!cancelled) setDoc(opened);
        } catch (e) {
          if (!cancelled) setErr((e as Error).message);
        }
      } else if (k === "text") {
        const t = await blob.slice(0, 50_000).text();
        if (!cancelled) setText(t);
      }
    });
    return () => {
      cancelled = true;
      opened?.loadingTask.destroy();
    };
  }, [blob]);

  if (err) return <p className="text-sm text-danger">{err}</p>;
  if (!kind || !url) return <Skeleton className="h-64 w-full" />;
  if (kind === "pdf")
    return doc ? (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
        {Array.from({ length: Math.min(doc.numPages, 200) }, (_, i) => (
          <figure key={i} className="space-y-1.5">
            <PdfPageThumb doc={doc} page={i + 1} width={220} className="border border-line" />
            <figcaption className="text-center text-[11.5px] text-muted">Page {i + 1}</figcaption>
          </figure>
        ))}
        {doc.numPages > 200 && <p className="col-span-full text-center text-sm text-muted">Showing the first 200 of {doc.numPages} pages.</p>}
      </div>
    ) : (
      <Skeleton className="h-64 w-full" />
    );
  if (["png", "jpeg", "gif", "webp", "bmp", "avif"].includes(kind))
    // eslint-disable-next-line @next/next/no-img-element -- local blob preview
    return <img src={url} alt={name} className="checker mx-auto max-h-[70dvh] rounded-xl object-contain" />;
  if (["mp3", "wav", "ogg", "flac", "aac"].includes(kind) || blob.type.startsWith("audio")) return <audio src={url} controls className="w-full" />;
  if (["mp4", "webm"].includes(kind)) return <video src={url} controls className="mx-auto max-h-[70dvh] rounded-xl bg-black" />;
  if (kind === "text") return <pre className="max-h-[65dvh] overflow-auto whitespace-pre-wrap rounded-xl bg-surface-2 p-4 font-mono text-[12.5px] text-ink-2">{text}</pre>;
  return <p className="text-sm text-muted">No preview is available for this file type, but you can download it.</p>;
}

/** Before/after slider for two images. */
export function CompareSlider({ before, after }: { before: Blob; after: Blob }) {
  const a = useObjectUrl(before);
  const b = useObjectUrl(after);
  const [pos, setPos] = useState(50);
  if (!a || !b) return <Skeleton className="h-64 w-full" />;
  return (
    <div className="space-y-3">
      <div className="checker relative mx-auto w-fit max-w-full select-none overflow-hidden rounded-xl">
        {/* eslint-disable-next-line @next/next/no-img-element -- local blob preview */}
        <img src={b} alt="After" className="block max-h-[62dvh] max-w-full" draggable={false} />
        <div className="absolute inset-0 overflow-hidden" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- local blob preview */}
          <img src={a} alt="Before" className="block size-full object-fill" draggable={false} />
        </div>
        <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.2)]" style={{ left: `${pos}%` }} aria-hidden="true" />
        <span className="absolute left-2 top-2 rounded-md bg-ink/75 px-2 py-0.5 text-[11px] font-medium text-bg">Before</span>
        <span className="absolute right-2 top-2 rounded-md bg-ink/75 px-2 py-0.5 text-[11px] font-medium text-bg">After</span>
      </div>
      <input type="range" min={0} max={100} value={pos} onChange={(e) => setPos(Number(e.target.value))} className="w-full" aria-label="Comparison position" />
    </div>
  );
}
