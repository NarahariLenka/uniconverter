/**
 * Maps a detected file type (plus extension for container formats) to the
 * tools that accept it. Pure and side-effect free, so it is unit-tested.
 */
import type { FileKind } from "@/lib/files";

export interface FileRoute {
  label: string;
  tools: string[];
}

const BY_KIND: Partial<Record<FileKind, FileRoute>> = {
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

function byExtension(kind: FileKind, name: string): FileRoute | null {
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

/** Returns the matching tools, or null if no tool accepts the file. */
export function toolsForFile(kind: FileKind, name: string): FileRoute | null {
  return BY_KIND[kind] ?? byExtension(kind, name);
}
