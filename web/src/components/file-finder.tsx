"use client";
/**
 * "Drop a file, see what you can do with it." Reads only the first bytes
 * of the file in the browser to identify its real type. Nothing is uploaded.
 */
import Link from "next/link";
import { useRef, useState } from "react";
import { sniffFile, type FileKind } from "@/lib/files";
import { TOOL_MAP } from "@/lib/tools/registry";
import { formatBytes, cn } from "@/lib/utils";

const BY_KIND: Partial<Record<FileKind, { label: string; tools: string[] }>> = {
  pdf: { label: "PDF document", tools: ["merge-pdf", "split-pdf", "compress-pdf", "organize-pdf", "pdf-to-word", "pdf-to-jpg", "protect-pdf", "ocr"] },
  jpeg: { label: "JPEG image", tools: ["compress-image", "resize-image", "crop-image", "jpg-to-png", "convert-to-webp", "jpg-to-pdf", "ocr"] },
  png: { label: "PNG image", tools: ["compress-image", "resize-image", "crop-image", "png-to-jpg", "convert-to-webp", "png-to-pdf", "ocr"] },
  webp: { label: "WebP image", tools: ["webp-to-jpg", "compress-image", "resize-image", "crop-image", "images-to-pdf"] },
  heic: { label: "HEIC photo", tools: ["heic-to-jpg", "images-to-pdf", "ocr"] },
  gif: { label: "GIF image", tools: ["resize-image", "convert-to-webp", "images-to-pdf"] },
  bmp: { label: "Bitmap image", tools: ["png-to-jpg", "convert-to-webp", "resize-image"] },
  mp4: { label: "MP4 / MOV video", tools: ["mp4-to-mp3", "compress-video", "trim-video", "video-to-gif", "extract-audio", "video-converter"] },
  webm: { label: "WebM / MKV video", tools: ["video-converter", "mp4-to-mp3", "trim-video", "video-to-gif", "extract-audio"] },
  avi: { label: "AVI video", tools: ["video-converter", "mp4-to-mp3", "compress-video"] },
  mp3: { label: "MP3 audio", tools: ["audio-converter", "trim-audio"] },
  wav: { label: "WAV audio", tools: ["audio-converter", "trim-audio"] },
  aac: { label: "AAC audio", tools: ["audio-converter", "trim-audio"] },
  ogg: { label: "Ogg media", tools: ["audio-converter", "trim-audio"] },
  flac: { label: "FLAC audio", tools: ["audio-converter", "trim-audio"] },
};

function byExtension(kind: FileKind, name: string): { label: string; tools: string[] } | null {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if (kind === "zip" || kind === "ole") {
    if (["docx", "doc", "odt"].includes(ext)) return { label: "Word document", tools: ["word-to-pdf", "word-to-txt"] };
    if (["xlsx", "xls", "ods"].includes(ext)) return { label: "Spreadsheet", tools: ["excel-to-pdf", "excel-to-csv"] };
    if (["pptx", "ppt", "odp"].includes(ext)) return { label: "Presentation", tools: ["powerpoint-to-pdf"] };
  }
  if (ext === "rtf") return { label: "Rich text document", tools: ["word-to-pdf"] };
  if (kind === "text") {
    if (["csv", "tsv"].includes(ext)) return { label: "CSV data", tools: ["csv-to-excel", "txt-to-pdf"] };
    if (["html", "htm"].includes(ext)) return { label: "HTML page", tools: ["html-to-pdf"] };
    return { label: "Plain text", tools: ["txt-to-pdf"] };
  }
  return null;
}

export function FileFinder() {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [result, setResult] = useState<{ name: string; size: number; label: string; tools: string[] } | null | "unknown">(null);

  const inspect = async (files: FileList | null) => {
    const f = files?.[0];
    if (!f) return;
    const kind = await sniffFile(f);
    const match = BY_KIND[kind] ?? byExtension(kind, f.name);
    setResult(match ? { name: f.name, size: f.size, ...match } : "unknown");
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        inspect(e.dataTransfer.files);
      }}
      className={cn("flex min-h-[260px] flex-col rounded-lg border bg-surface p-5 transition-colors", over ? "border-brand" : "border-line-strong")}
    >
      <input ref={input} type="file" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => { inspect(e.target.files); e.target.value = ""; }} />
      <p className="font-mono text-xs uppercase tracking-wider text-brand">Find a tool</p>
      {result && result !== "unknown" ? (
        <div className="mt-3 flex flex-1 flex-col" aria-live="polite">
          <p className="truncate text-[15px] font-semibold text-ink" title={result.name}>
            {result.name}
          </p>
          <p className="font-mono text-xs text-muted">
            {result.label} · {formatBytes(result.size)}
          </p>
          <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2">
            {result.tools.map((slug) => (
              <li key={slug}>
                <Link href={`/tools/${slug}`} className="text-[15px] text-ink underline decoration-line-strong underline-offset-4 hover:decoration-brand">
                  {TOOL_MAP.get(slug)?.name}
                </Link>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => setResult(null)} className="mt-auto self-start pt-4 text-sm text-muted hover:text-ink">
            Try another file
          </button>
        </div>
      ) : (
        <div className="mt-3 flex flex-1 flex-col" aria-live="polite">
          <p className="text-xl font-semibold leading-snug tracking-tight text-ink">Drop any file here to see what you can do with it.</p>
          <p className="mt-2 text-sm text-muted">
            {result === "unknown" ? "That file type isn't supported yet. Try a PDF, Office document, image, audio or video file." : "The type is detected in your browser. Nothing is uploaded."}
          </p>
          <button
            type="button"
            onClick={() => input.current?.click()}
            className="mt-auto self-start rounded-md border border-line-strong bg-bg px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface-2"
          >
            Choose a file
          </button>
        </div>
      )}
    </div>
  );
}
