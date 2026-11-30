"use client";
/**
 * Browser-native image processing (Canvas + createImageBitmap). HEIC is
 * decoded with heic2any (libheif, LGPL, loaded on demand).
 */
import { sniffFile } from "@/lib/files";
import { ToolError } from "@/lib/pdf/client";

export type OutputFormat = "jpeg" | "png" | "webp";
export const MIME: Record<OutputFormat, string> = { jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };
export const EXT: Record<OutputFormat, string> = { jpeg: "jpg", png: "png", webp: "webp" };

const MAX_PIXELS = 60_000_000; // decompression-bomb guard (~7700 x 7700)
const MAX_DIMENSION = 16_384; // Canvas limit in most browsers

const encodeSupport = new Map<OutputFormat, boolean>();
export async function canEncode(format: OutputFormat): Promise<boolean> {
  if (format !== "webp") return true;
  if (encodeSupport.has(format)) return encodeSupport.get(format)!;
  const c = document.createElement("canvas");
  c.width = c.height = 2;
  const ok = await new Promise<boolean>((r) => c.toBlob((b) => r(!!b && b.type === MIME[format]), MIME[format]));
  encodeSupport.set(format, ok);
  return ok;
}

async function heicToBlob(file: Blob): Promise<Blob> {
  const { default: heic2any } = await import("heic2any");
  try {
    const out = await heic2any({ blob: file, toType: "image/png" });
    return Array.isArray(out) ? out[0] : out;
  } catch {
    throw new ToolError("This HEIC image could not be decoded. Some HEIC variants (e.g. 10-bit or multi-image) are not supported in the browser.");
  }
}

/** Decodes any supported image into an ImageBitmap, honouring EXIF orientation. */
export async function decodeImage(file: Blob): Promise<ImageBitmap> {
  const kind = await sniffFile(file);
  let source: Blob = file;
  if (kind === "heic") source = await heicToBlob(file);
  else if (!["png", "jpeg", "gif", "webp", "bmp", "avif"].includes(kind)) {
    throw new ToolError("This file is not a supported image (JPG, PNG, WebP, GIF, BMP, AVIF or HEIC).", "bad-input");
  }
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(source, { imageOrientation: "from-image" });
  } catch {
    throw new ToolError(
      kind === "avif" ? "Your browser cannot decode AVIF images." : "This image could not be decoded — it may be corrupted.",
      "invalid",
    );
  }
  if (bmp.width * bmp.height > MAX_PIXELS || bmp.width > MAX_DIMENSION || bmp.height > MAX_DIMENSION) {
    const w = bmp.width;
    const h = bmp.height;
    bmp.close();
    throw new ToolError(`This image is ${w}×${h} pixels, which exceeds the safe limit for in-browser processing.`, "too-large");
  }
  return bmp;
}

export function makeCanvas(w: number, h: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w));
  canvas.height = Math.max(1, Math.round(h));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new ToolError("Canvas is not available in this browser.");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  return { canvas, ctx };
}

export async function encodeCanvas(canvas: HTMLCanvasElement, format: OutputFormat, quality = 0.9): Promise<Blob> {
  if (!(await canEncode(format))) {
    throw new ToolError("Your browser cannot encode WebP images (Safari before version 17). Try Chrome, Edge or Firefox.", "unsupported");
  }
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, MIME[format], format === "png" ? undefined : quality));
  canvas.width = canvas.height = 0;
  if (!blob) throw new ToolError("The image could not be encoded.");
  return blob;
}

export interface TransformOptions {
  format: OutputFormat;
  quality: number; // 0..1
  /** Target size; undefined keeps original. */
  width?: number;
  height?: number;
  rotate?: 0 | 90 | 180 | 270;
  flipH?: boolean;
  flipV?: boolean;
  crop?: { x: number; y: number; width: number; height: number }; // in source pixels
  background?: string; // used when flattening transparency into JPEG
}

/** Applies crop -> rotate/flip -> resize -> encode in one pass. */
export async function transformImage(file: Blob, o: TransformOptions): Promise<{ blob: Blob; width: number; height: number }> {
  const bmp = await decodeImage(file);
  try {
    const crop = o.crop ?? { x: 0, y: 0, width: bmp.width, height: bmp.height };
    const cw = Math.max(1, Math.round(crop.width));
    const ch = Math.max(1, Math.round(crop.height));
    const rot = o.rotate ?? 0;
    const swapped = rot === 90 || rot === 270;
    const baseW = swapped ? ch : cw;
    const baseH = swapped ? cw : ch;
    const outW = Math.min(MAX_DIMENSION, Math.max(1, Math.round(o.width ?? baseW)));
    const outH = Math.min(MAX_DIMENSION, Math.max(1, Math.round(o.height ?? baseH)));
    const { canvas, ctx } = makeCanvas(outW, outH);
    if (o.format === "jpeg") {
      ctx.fillStyle = o.background ?? "#ffffff";
      ctx.fillRect(0, 0, outW, outH);
    }
    ctx.translate(outW / 2, outH / 2);
    ctx.rotate((rot * Math.PI) / 180);
    ctx.scale(o.flipH ? -1 : 1, o.flipV ? -1 : 1);
    const dw = swapped ? outH : outW;
    const dh = swapped ? outW : outH;
    ctx.drawImage(bmp, crop.x, crop.y, cw, ch, -dw / 2, -dh / 2, dw, dh);
    const blob = await encodeCanvas(canvas, o.format, o.quality);
    return { blob, width: outW, height: outH };
  } finally {
    bmp.close();
  }
}

export async function imageSize(file: Blob) {
  const bmp = await decodeImage(file);
  const size = { width: bmp.width, height: bmp.height };
  bmp.close();
  return size;
}

/** Converts any image to PNG/JPEG bytes that pdf-lib can embed. */
export async function toEmbeddable(file: Blob): Promise<{ bytes: ArrayBuffer; type: "png" | "jpeg" }> {
  const kind = await sniffFile(file);
  if (kind === "jpeg" || kind === "png") return { bytes: await file.arrayBuffer(), type: kind };
  const { blob } = await transformImage(file, { format: "png", quality: 1 });
  return { bytes: await blob.arrayBuffer(), type: "png" };
}

/**
 * Compresses towards a quality setting; if the result is larger than the
 * original (common for already-optimised files), the original is kept.
 */
export async function compressImage(file: File, quality: number, maxWidth?: number): Promise<{ blob: Blob; kept: boolean; format: OutputFormat }> {
  const kind = await sniffFile(file);
  const format: OutputFormat = kind === "png" ? "png" : kind === "webp" ? "webp" : "jpeg";
  const bmpSize = await imageSize(file);
  const scale = maxWidth && bmpSize.width > maxWidth ? maxWidth / bmpSize.width : 1;
  // PNG has no quality knob in canvas; for PNG we reduce resolution or switch to WebP when the user asks for it.
  const target: OutputFormat = format === "png" && quality < 0.95 && (await canEncode("webp")) ? "webp" : format;
  const { blob } = await transformImage(file, {
    format: target,
    quality,
    width: Math.round(bmpSize.width * scale),
    height: Math.round(bmpSize.height * scale),
  });
  if (blob.size >= file.size && scale === 1 && target === format) return { blob: file, kept: true, format };
  return { blob, kept: false, format: target };
}
