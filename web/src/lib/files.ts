/**
 * File helpers: real type detection from magic bytes, filename sanitising,
 * downloads and ZIP packaging. Everything here runs in the browser.
 */

export type FileKind =
  | "pdf"
  | "png"
  | "jpeg"
  | "gif"
  | "webp"
  | "bmp"
  | "tiff"
  | "heic"
  | "avif"
  | "zip" // docx / xlsx / pptx / odt ... (OOXML & ODF are ZIP containers)
  | "ole" // legacy .doc / .xls / .ppt
  | "mp4" // ISO-BMFF (mp4, mov, m4a, 3gp)
  | "webm" // Matroska / WebM
  | "avi"
  | "mp3"
  | "wav"
  | "ogg"
  | "flac"
  | "aac"
  | "text"
  | "unknown";

function startsWith(bytes: Uint8Array, sig: number[], offset = 0) {
  if (bytes.length < offset + sig.length) return false;
  return sig.every((b, i) => bytes[offset + i] === b);
}

function ascii(bytes: Uint8Array, start: number, end: number) {
  return String.fromCharCode(...bytes.slice(start, end));
}

/** Detects the container format of a file from its first bytes. */
export function sniffBytes(bytes: Uint8Array): FileKind {
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) return "pdf"; // %PDF-
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "jpeg";
  if (startsWith(bytes, [0x47, 0x49, 0x46, 0x38])) return "gif";
  if (startsWith(bytes, [0x42, 0x4d])) return "bmp";
  if (startsWith(bytes, [0x49, 0x49, 0x2a, 0x00]) || startsWith(bytes, [0x4d, 0x4d, 0x00, 0x2a])) return "tiff";
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46])) {
    const fourcc = ascii(bytes, 8, 12);
    if (fourcc === "WEBP") return "webp";
    if (fourcc === "WAVE") return "wav";
    if (fourcc === "AVI ") return "avi";
  }
  if (bytes.length >= 12 && ascii(bytes, 4, 8) === "ftyp") {
    const brand = ascii(bytes, 8, 12);
    if (["heic", "heix", "hevc", "hevx", "heim", "heis", "mif1", "msf1"].includes(brand)) return "heic";
    if (["avif", "avis"].includes(brand)) return "avif";
    return "mp4";
  }
  if (startsWith(bytes, [0x50, 0x4b, 0x03, 0x04])) return "zip";
  if (startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) return "ole";
  if (startsWith(bytes, [0x1a, 0x45, 0xdf, 0xa3])) return "webm";
  if (startsWith(bytes, [0x49, 0x44, 0x33])) return "mp3"; // ID3
  if (bytes.length > 1 && bytes[0] === 0xff && (bytes[1] & 0xf6) === 0xf0) return "aac"; // ADTS
  if (bytes.length > 1 && bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0) return "mp3"; // MPEG frame sync
  if (startsWith(bytes, [0x4f, 0x67, 0x67, 0x53])) return "ogg";
  if (startsWith(bytes, [0x66, 0x4c, 0x61, 0x43])) return "flac";
  if (looksLikeText(bytes)) return "text";
  return "unknown";
}

function looksLikeText(bytes: Uint8Array) {
  if (bytes.length === 0) return true;
  const n = Math.min(bytes.length, 4096);
  let suspicious = 0;
  for (let i = 0; i < n; i++) {
    const b = bytes[i];
    if (b === 0) return false;
    if (b < 7 || (b > 13 && b < 32 && b !== 27)) suspicious++;
  }
  return suspicious / n < 0.02;
}

export async function sniffFile(file: Blob): Promise<FileKind> {
  const head = new Uint8Array(await file.slice(0, 4096).arrayBuffer());
  return sniffBytes(head);
}

/** Groups of kinds a tool can accept. */
export const KIND_GROUPS = {
  pdf: ["pdf"],
  image: ["png", "jpeg", "gif", "webp", "bmp", "heic", "avif"],
  rasterImage: ["png", "jpeg", "gif", "webp", "bmp", "avif"],
  jpeg: ["jpeg"],
  png: ["png"],
  heic: ["heic"],
  office: ["zip", "ole"],
  text: ["text"],
  audio: ["mp3", "wav", "ogg", "flac", "aac", "mp4", "webm"],
  video: ["mp4", "webm", "avi", "ogg"],
} satisfies Record<string, FileKind[]>;

export type KindGroup = keyof typeof KIND_GROUPS;

/**
 * Removes path components, control characters and characters reserved on
 * common file systems. Never returns an empty string.
 */
export function sanitizeFilename(name: string, fallback = "file"): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  const cleaned = base
     
    .replace(/[\u0000-\u001f\u007f<>:"|?*]/g, "")
    .replace(/^[.\s]+/, "")
    .replace(/[.\s]+$/, "")
    .replace(/\s+/g, " ")
    .slice(0, 180);
  const reserved = /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i;
  if (!cleaned || reserved.test(cleaned)) return fallback;
  return cleaned;
}

export function baseName(name: string) {
  const clean = sanitizeFilename(name);
  const dot = clean.lastIndexOf(".");
  return dot > 0 ? clean.slice(0, dot) : clean;
}

export function withExtension(name: string, ext: string) {
  return `${baseName(name)}.${ext.replace(/^\./, "")}`;
}

/** Ensures every name in a list is unique by appending " (2)", " (3)"... */
export function dedupeNames(names: string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((n) => {
    const key = n.toLowerCase();
    const count = seen.get(key) ?? 0;
    seen.set(key, count + 1);
    if (count === 0) return n;
    const dot = n.lastIndexOf(".");
    return dot > 0 ? `${n.slice(0, dot)} (${count + 1})${n.slice(dot)}` : `${n} (${count + 1})`;
  });
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = sanitizeFilename(filename);
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Give the browser time to start the download before revoking.
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export async function zipBlobs(files: { name: string; blob: Blob }[]): Promise<Blob> {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  const names = dedupeNames(files.map((f) => sanitizeFilename(f.name)));
  files.forEach((f, i) => zip.file(names[i], f.blob));
  return zip.generateAsync({ type: "blob", compression: "DEFLATE", compressionOptions: { level: 6 } });
}

export const MB = 1024 * 1024;
