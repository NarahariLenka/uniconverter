"use client";
/**
 * Main-thread facade over the PDF worker. Falls back to running the same
 * operations on the main thread if module workers are unavailable.
 */
import type * as Ops from "./ops";

type OpsModule = typeof Ops;
type Handlers = {
  merge: OpsModule["merge"];
  organize: OpsModule["organize"];
  extractPages: OpsModule["extractPages"];
  deletePages: OpsModule["deletePages"];
  rotate: OpsModule["rotate"];
  split: OpsModule["split"];
  addPageNumbers: OpsModule["addPageNumbers"];
  watermark: OpsModule["watermark"];
  protect: OpsModule["protect"];
  unlock: OpsModule["unlock"];
  readMetadata: OpsModule["readMetadata"];
  writeMetadata: OpsModule["writeMetadata"];
  imagesToPdf: OpsModule["imagesToPdf"];
  textToPdf: OpsModule["textToPdf"];
  optimise: OpsModule["optimise"];
  pdfFromPageImages: OpsModule["pdfFromPageImages"];
  getInfo: OpsModule["getInfo"];
};

export class ToolError extends Error {
  constructor(
    message: string,
    public code = "invalid",
  ) {
    super(message);
  }
}

let worker: Worker | null = null;
let workerBroken = false;
let seq = 0;
const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: unknown) => void }>();

function getWorker(): Worker | null {
  if (workerBroken || typeof Worker === "undefined") return null;
  if (worker) return worker;
  try {
    worker = new Worker(new URL("../../workers/pdf.worker.ts", import.meta.url), { type: "module", name: "pdf-ops" });
    worker.onmessage = (e: MessageEvent<{ id: number; ok: boolean; result?: unknown; error?: { message: string; code: string } }>) => {
      const p = pending.get(e.data.id);
      if (!p) return;
      pending.delete(e.data.id);
      if (e.data.ok) p.resolve(e.data.result);
      else p.reject(new ToolError(e.data.error?.message ?? "Processing failed.", e.data.error?.code));
    };
    worker.onerror = (ev) => {
      ev.preventDefault?.();
      // A crash (e.g. out of memory) rejects everything in flight.
      for (const [, p] of pending) p.reject(new ToolError("The PDF engine stopped unexpectedly — the file may be too large for your device's memory."));
      pending.clear();
      worker?.terminate();
      worker = null;
    };
    return worker;
  } catch {
    workerBroken = true;
    return null;
  }
}

function transferablesOf(args: unknown[]): Transferable[] {
  const out: Transferable[] = [];
  const visit = (v: unknown) => {
    if (v instanceof ArrayBuffer) out.push(v);
    else if (Array.isArray(v)) v.forEach(visit);
    else if (v && typeof v === "object" && !(v instanceof Uint8Array)) Object.values(v).forEach(visit);
  };
  args.forEach(visit);
  return [...new Set(out)];
}

/**
 * Calls an operation in the worker. ArrayBuffers passed in are transferred
 * (detached) — pass copies if you need to reuse them.
 */
export async function pdfOp<K extends keyof Handlers>(op: K, ...args: Parameters<Handlers[K]>): Promise<Awaited<ReturnType<Handlers[K]>>> {
  const w = getWorker();
  if (!w) {
    const ops = await import("./ops");
    try {
      return (await (ops[op] as (...a: unknown[]) => unknown)(...args)) as Awaited<ReturnType<Handlers[K]>>;
    } catch (e) {
      throw new ToolError((e as Error).message, (e as Ops.PdfOpError).code);
    }
  }
  const id = ++seq;
  return new Promise<Awaited<ReturnType<Handlers[K]>>>((resolve, reject) => {
    pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
    w.postMessage({ id, op, args }, transferablesOf(args));
  });
}

let fontPromise: Promise<ArrayBuffer> | null = null;
/** Noto Sans (SIL OFL) for text outside the WinAnsi range. Returns a fresh copy each call. */
export async function loadUnicodeFont(): Promise<ArrayBuffer> {
  fontPromise ??= fetch("/fonts/NotoSans-Regular.ttf").then((r) => {
    if (!r.ok) throw new ToolError("Could not load the font needed for this text.");
    return r.arrayBuffer();
  });
  try {
    return (await fontPromise).slice(0);
  } catch (e) {
    fontPromise = null;
    throw e;
  }
}

/** Only fetch the 430 KB font when the text actually needs it. */
export async function fontIfNeeded(text: string): Promise<ArrayBuffer | undefined> {
   
  return /[^\u0000-ÿ]/.test(text) ? loadUnicodeFont() : undefined;
}

export const toBlob = (bytes: Uint8Array, type = "application/pdf") => new Blob([bytes as BlobPart], { type });
