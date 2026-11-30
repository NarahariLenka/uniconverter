"use client";
/** Helpers shared by tool groups. */
import { pdfOp, toBlob, ToolError } from "@/lib/pdf/client";
import { openPdf, renderPage, canvasToBlob, releaseCanvas } from "@/lib/pdf/render";
import { parsePageRanges, rangesToIndices } from "@/lib/pages";
import { baseName } from "@/lib/files";
import type { Ctx, Output } from "./framework/types";

export const readBuf = (f: Blob) => f.arrayBuffer();

export function checkAbort(signal: AbortSignal) {
  if (signal.aborted) throw new ToolError("Cancelled.", "cancelled");
}

export function pdfOutput(bytes: Uint8Array, name: string, note?: string): Output {
  return { name, blob: toBlob(bytes), note };
}

/** Renders selected pages of a PDF to images. */
export async function pdfToImages(
  file: File,
  o: { format: "jpeg" | "png"; dpi: number; quality: number; pages: string },
  ctx: Ctx,
): Promise<Output[]> {
  const doc = await openPdf(await readBuf(file));
  try {
    const indices = o.pages.trim() ? rangesToIndices(parsePageRanges(o.pages, doc.numPages)) : Array.from({ length: doc.numPages }, (_, i) => i);
    const out: Output[] = [];
    const ext = o.format === "jpeg" ? "jpg" : "png";
    for (let k = 0; k < indices.length; k++) {
      checkAbort(ctx.signal);
      ctx.progress(k / indices.length, `Rendering page ${indices[k] + 1} (${k + 1} of ${indices.length})`);
      const page = await doc.getPage(indices[k] + 1);
      const canvas = await renderPage(page, o.dpi / 72);
      const blob = await canvasToBlob(canvas, o.format === "jpeg" ? "image/jpeg" : "image/png", o.quality);
      releaseCanvas(canvas);
      page.cleanup();
      out.push({ name: `${baseName(file.name)}-page-${String(indices[k] + 1).padStart(String(doc.numPages).length, "0")}.${ext}`, blob });
    }
    ctx.progress(1);
    return out;
  } finally {
    await doc.loadingTask.destroy();
  }
}

/** Lossy compression: re-render every page as a JPEG at the given DPI. */
export async function rasterCompress(file: File, dpi: number, quality: number, ctx: Ctx): Promise<Uint8Array> {
  const doc = await openPdf(await readBuf(file));
  try {
    const pages: { jpeg: ArrayBuffer; width: number; height: number }[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      checkAbort(ctx.signal);
      ctx.progress(((n - 1) / doc.numPages) * 0.9, `Compressing page ${n} of ${doc.numPages}`);
      const page = await doc.getPage(n);
      const vp = page.getViewport({ scale: 1 });
      const canvas = await renderPage(page, dpi / 72);
      const blob = await canvasToBlob(canvas, "image/jpeg", quality);
      releaseCanvas(canvas);
      page.cleanup();
      pages.push({ jpeg: await blob.arrayBuffer(), width: vp.width, height: vp.height });
    }
    ctx.progress(0.95, "Building PDF…");
    return await pdfOp("pdfFromPageImages", pages);
  } finally {
    await doc.loadingTask.destroy();
  }
}
