/**
 * Runs pdf-lib operations off the main thread so large documents never
 * freeze the UI. Messages: { id, op, args } -> { id, ok, result | error }.
 */
import * as ops from "../lib/pdf/ops";

type OpName = keyof typeof handlers;

const handlers = {
  merge: (files: ArrayBuffer[]) => ops.merge(files),
  organize: (bytes: ArrayBuffer, pages: ops.PageSpec[]) => ops.organize(bytes, pages),
  extractPages: (bytes: ArrayBuffer, indices: number[]) => ops.extractPages(bytes, indices),
  deletePages: (bytes: ArrayBuffer, indices: number[]) => ops.deletePages(bytes, indices),
  rotate: (bytes: ArrayBuffer, angle: number, indices?: number[]) => ops.rotate(bytes, angle, indices),
  split: (bytes: ArrayBuffer, mode: ops.SplitMode) => ops.split(bytes, mode),
  addPageNumbers: (bytes: ArrayBuffer, o: ops.PageNumberOptions, font?: ArrayBuffer) => ops.addPageNumbers(bytes, o, font),
  watermark: (bytes: ArrayBuffer, o: ops.WatermarkOptions, font?: ArrayBuffer) => ops.watermark(bytes, o, font),
  protect: (bytes: ArrayBuffer, o: ops.ProtectOptions) => ops.protect(bytes, o),
  unlock: (bytes: ArrayBuffer, password: string) => ops.unlock(bytes, password),
  readMetadata: (bytes: ArrayBuffer) => ops.readMetadata(bytes),
  writeMetadata: (bytes: ArrayBuffer, m: ops.PdfMetadata) => ops.writeMetadata(bytes, m),
  imagesToPdf: (images: ops.ImageInput[], o: ops.ImagesToPdfOptions) => ops.imagesToPdf(images, o),
  textToPdf: (text: string, font: ArrayBuffer | undefined, o: ops.TextToPdfOptions) => ops.textToPdf(text, font, o),
  optimise: (bytes: ArrayBuffer) => ops.optimise(bytes),
  pdfFromPageImages: (pages: { jpeg: ArrayBuffer; width: number; height: number }[]) => ops.pdfFromPageImages(pages),
  getInfo: (bytes: ArrayBuffer) => ops.getInfo(bytes),
};

function collectTransferables(value: unknown, out: Transferable[] = []): Transferable[] {
  if (value instanceof Uint8Array) out.push(value.buffer as ArrayBuffer);
  else if (Array.isArray(value)) value.forEach((v) => collectTransferables(v, out));
  else if (value && typeof value === "object") Object.values(value).forEach((v) => collectTransferables(v, out));
  return out;
}

self.onmessage = async (e: MessageEvent<{ id: number; op: OpName; args: unknown[] }>) => {
  const { id, op, args } = e.data;
  try {
    const fn = handlers[op] as (...a: unknown[]) => Promise<unknown>;
    if (!fn) throw new ops.PdfOpError(`Unknown operation ${op}`);
    const result = await fn(...args);
    const transfer = [...new Set(collectTransferables(result))];
    (self as unknown as { postMessage: (m: unknown, t: Transferable[]) => void }).postMessage({ id, ok: true, result }, transfer);
  } catch (err) {
    const e2 = err as ops.PdfOpError;
    self.postMessage({ id, ok: false, error: { message: e2?.message ?? "Processing failed.", code: e2?.code ?? "invalid" } });
  }
};

export {};
