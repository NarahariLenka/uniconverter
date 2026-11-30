"use client";
/**
 * ffmpeg.wasm (FFmpeg compiled to WebAssembly, GPL-2.0-or-later core).
 * Runs entirely in a Web Worker in the user's browser; media never leaves
 * the device. The ~31 MB engine is downloaded once on first use and then
 * served from the browser cache.
 */
import type { FFmpeg } from "@ffmpeg/ffmpeg";
import { ToolError } from "@/lib/pdf/client";
import { MB } from "@/lib/files";

const CORE_VERSION = "0.12.10";
/** Pinned engine build, mirrored on two independent CDNs for resilience. */
const CORE_BASES = [
  `https://cdn.jsdelivr.net/npm/@ffmpeg/core@${CORE_VERSION}/dist/esm`,
  `https://unpkg.com/@ffmpeg/core@${CORE_VERSION}/dist/esm`,
];

const FFMPEG_MODULE_URL = "/vendor/ffmpeg/index.js";

/** WebAssembly memory is capped (~2 GB); input + output must fit. */
export const MAX_MEDIA_BYTES = 700 * MB;

let instance: FFmpeg | null = null;
let loading: Promise<FFmpeg> | null = null;

export type LoadStage = (message: string, progress?: number) => void;

const NETWORK_MSG = "Could not download the media engine (~31 MB). Check your connection, VPN or firewall, then try again.";

async function fetchWithProgress(url: string, type: string, onProgress?: (p: number) => void): Promise<string> {
  let res: Response;
  try {
    res = await fetch(url, { mode: "cors", credentials: "omit" });
  } catch {
    throw new ToolError(NETWORK_MSG, "network");
  }
  if (!res.ok || !res.body) throw new ToolError(NETWORK_MSG, "network");
  const total = Number(res.headers.get("content-length")) || 0;
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    if (total) onProgress?.(received / total);
  }
  return URL.createObjectURL(new Blob(chunks as BlobPart[], { type }));
}

export async function getFFmpeg(onStage?: LoadStage): Promise<FFmpeg> {
  if (instance) return instance;
  loading ??= (async () => {
    try {
      // Loaded from our own origin at runtime (see scripts/copy-assets.mjs).
      const { FFmpeg } = (await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ FFMPEG_MODULE_URL)) as typeof import("@ffmpeg/ffmpeg");
      const ff = new FFmpeg();
      onStage?.("Downloading media engine (one-time, ~31 MB)…", 0);
      let coreURL = "";
      let wasmURL = "";
      let lastError: unknown = null;
      // Try each mirror (twice for transient failures) before giving up.
      for (const base of [...CORE_BASES, ...CORE_BASES]) {
        try {
          coreURL = await fetchWithProgress(`${base}/ffmpeg-core.js`, "text/javascript");
          wasmURL = await fetchWithProgress(`${base}/ffmpeg-core.wasm`, "application/wasm", (p) => onStage?.("Downloading media engine (one-time, ~31 MB)…", p));
          lastError = null;
          break;
        } catch (e) {
          if (coreURL) URL.revokeObjectURL(coreURL);
          coreURL = "";
          lastError = e;
        }
      }
      if (lastError) throw lastError;
      onStage?.("Starting media engine…");
      await ff.load({ coreURL, wasmURL });
      instance = ff;
      return ff;
    } catch (e) {
      loading = null;
      if (e instanceof ToolError) throw e;
      throw new ToolError("The media engine failed to start. Your browser may not support WebAssembly in this mode.", "unsupported");
    }
  })();
  return loading;
}

/** Hard-stops any running job. The engine is re-created on next use. */
export function terminateFFmpeg() {
  instance?.terminate();
  instance = null;
  loading = null;
}

export interface RunOptions {
  input: File | Blob;
  inputName: string; // e.g. "input.mp4" — fixed, never user-controlled
  outputName: string; // e.g. "output.mp3"
  args: string[]; // arguments between -i and output
  preInputArgs?: string[];
  onProgress?: (ratio: number) => void;
  onStage?: LoadStage;
  durationHint?: number; // seconds of output, for progress when ffmpeg reports time only
}

/**
 * Executes one ffmpeg command. Inputs are written to the in-memory FS under
 * fixed names, so user file names never reach the command line.
 */
export async function runFFmpeg(o: RunOptions): Promise<Uint8Array> {
  if (o.input.size > MAX_MEDIA_BYTES) {
    throw new ToolError(`Files larger than ${MAX_MEDIA_BYTES / MB} MB cannot be processed in the browser.`, "too-large");
  }
  const ff = await getFFmpeg(o.onStage);
  const logs: string[] = [];
  const onLog = ({ message }: { message: string }) => {
    logs.push(message);
    if (logs.length > 200) logs.shift();
    if (o.durationHint && o.onProgress) {
      const m = /time=(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(message);
      if (m) o.onProgress(Math.min(0.99, (+m[1] * 3600 + +m[2] * 60 + +m[3]) / o.durationHint));
    }
  };
  const onProg = ({ progress }: { progress: number }) => {
    if (!o.durationHint && Number.isFinite(progress) && progress >= 0 && progress <= 1) o.onProgress?.(progress);
  };
  ff.on("log", onLog);
  ff.on("progress", onProg);
  o.onStage?.("Reading file…");
  try {
    await ff.writeFile(o.inputName, new Uint8Array(await o.input.arrayBuffer()));
    o.onStage?.("Processing…");
    const code = await ff.exec([...(o.preInputArgs ?? []), "-i", o.inputName, ...o.args, "-y", o.outputName]);
    if (code !== 0) throw new ToolError(explainFailure(logs), "invalid");
    const data = await ff.readFile(o.outputName);
    if (typeof data === "string" || data.byteLength === 0) throw new ToolError(explainFailure(logs), "invalid");
    o.onProgress?.(1);
    return data;
  } catch (e) {
    if (e instanceof ToolError) throw e;
    const msg = String((e as Error)?.message ?? e);
    if (/terminate/i.test(msg)) throw new ToolError("Cancelled.", "cancelled");
    if (/memory|OOM|Aborted/i.test(msg)) throw new ToolError("Your browser ran out of memory processing this file. Try a shorter or smaller file.", "too-large");
    throw new ToolError(explainFailure(logs), "invalid");
  } finally {
    ff.off("log", onLog);
    ff.off("progress", onProg);
    await ff.deleteFile(o.inputName).catch(() => {});
    await ff.deleteFile(o.outputName).catch(() => {});
  }
}

function explainFailure(logs: string[]): string {
  const text = logs.join("\n");
  if (/does not contain any stream|Output file #0 does not contain|matches no streams/i.test(text)) return "This file has no audio/video stream of the required type.";
  if (/Invalid data found when processing input|moov atom not found/i.test(text)) return "This file is corrupted or not a supported media format.";
  if (/Unknown encoder|Encoder not found/i.test(text)) return "This output format is not supported by the in-browser engine.";
  return "The media engine could not process this file. It may be corrupted or use an unsupported codec.";
}

/** Reads duration (seconds) using the browser's own media element (no engine download needed). */
export function probeDuration(file: Blob): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const el = document.createElement(file.type.startsWith("audio") ? "audio" : "video");
    const done = (v: number) => {
      URL.revokeObjectURL(url);
      el.removeAttribute("src");
      resolve(v);
    };
    el.preload = "metadata";
    el.onloadedmetadata = () => done(Number.isFinite(el.duration) ? el.duration : NaN);
    el.onerror = () => done(NaN);
    setTimeout(() => done(NaN), 8000);
    el.src = url;
  });
}
