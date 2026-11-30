"use client";
/**
 * PDF rendering with Mozilla pdf.js (Apache-2.0). Parsing happens in the
 * pdf.js worker; only canvas painting happens on the main thread.
 */
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import { ToolError } from "./client";

let lib: Promise<typeof import("pdfjs-dist")> | null = null;

async function pdfjs() {
  lib ??= import("pdfjs-dist").then((m) => {
    m.GlobalWorkerOptions.workerSrc = "/vendor/pdfjs/pdf.worker.min.mjs";
    return m;
  });
  return lib;
}

export async function openPdf(data: ArrayBuffer | Uint8Array, password?: string): Promise<PDFDocumentProxy> {
  const m = await pdfjs();
  // pdf.js takes ownership of the buffer, so always hand it a copy.
  const copy = data instanceof Uint8Array ? data.slice() : new Uint8Array(data.slice(0));
  const task = m.getDocument({
    data: copy,
    password,
    cMapUrl: "/vendor/pdfjs/cmaps/",
    cMapPacked: true,
    standardFontDataUrl: "/vendor/pdfjs/standard_fonts/",
    wasmUrl: "/vendor/pdfjs/wasm/",
    enableXfa: false,
    disableAutoFetch: true,
  });
  try {
    const doc = await task.promise;
    if (doc.numPages > 2000) {
      await doc.loadingTask.destroy();
      throw new ToolError(`This PDF has ${doc.numPages} pages; the limit is 2000.`, "too-large");
    }
    return doc;
  } catch (e) {
    if (e instanceof ToolError) throw e;
    const name = (e as { name?: string })?.name;
    if (name === "PasswordException") {
      throw new ToolError(
        password ? "The password is incorrect." : "This PDF is password-protected. Use the Unlock PDF tool first.",
        password ? "wrong-password" : "encrypted",
      );
    }
    throw new ToolError("This file could not be opened as a PDF. It may be corrupted.", "invalid");
  }
}

/** Renders a page onto a new canvas. `scale` 1 = 72 DPI. Caps pixel count to protect memory. */
export async function renderPage(page: PDFPageProxy, scale: number, background = "#ffffff"): Promise<HTMLCanvasElement> {
  const MAX_PIXELS = 36_000_000; // ~ 6000 x 6000
  let viewport = page.getViewport({ scale });
  const px = viewport.width * viewport.height;
  if (px > MAX_PIXELS) viewport = page.getViewport({ scale: scale * Math.sqrt(MAX_PIXELS / px) });
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  await page.render({ canvas, viewport, background }).promise;
  return canvas;
}

export function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new ToolError("Your browser could not encode this image."))), type, quality),
  );
}

/** Frees canvas backing memory immediately (important on mobile Safari). */
export function releaseCanvas(canvas: HTMLCanvasElement) {
  canvas.width = 0;
  canvas.height = 0;
}

export async function renderThumbnail(doc: PDFDocumentProxy, pageNumber: number, width = 180): Promise<string> {
  const page = await doc.getPage(pageNumber);
  const base = page.getViewport({ scale: 1 });
  const canvas = await renderPage(page, (width * (window.devicePixelRatio || 1)) / base.width);
  const blob = await canvasToBlob(canvas, "image/jpeg", 0.8);
  releaseCanvas(canvas);
  page.cleanup();
  return URL.createObjectURL(blob);
}

export async function extractText(doc: PDFDocumentProxy, pageNumber: number): Promise<string> {
  const page = await doc.getPage(pageNumber);
  const content = await page.getTextContent();
  let out = "";
  for (const item of content.items) {
    if ("str" in item) out += item.str + (item.hasEOL ? "\n" : "");
  }
  page.cleanup();
  return out;
}
