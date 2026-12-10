"use client";
/**
 * Client for the optional UniConvert processing API (FastAPI, see /api).
 * The API is only used by tools that cannot run in a browser.
 */
import { ToolError } from "@/lib/pdf/client";

export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, "");

export interface Capabilities {
  version: string;
  engines: Record<string, boolean>; // libreoffice, pdf2docx, pdfplumber, ytdlp, ffmpeg
  limits: { maxUploadMb: number; maxDownloadMb: number; jobTtlSeconds: number };
}

let capsPromise: Promise<Capabilities | null> | null = null;

export function getCapabilities(force = false): Promise<Capabilities | null> {
  if (!API_URL) return Promise.resolve(null);
  if (force) capsPromise = null;
  capsPromise ??= fetch(`${API_URL}/api/health`, { cache: "no-store", signal: AbortSignal.timeout(90_000) })
    .then((r) => (r.ok ? (r.json() as Promise<Capabilities>) : null))
    .catch(() => {
      capsPromise = null;
      return null;
    });
  return capsPromise;
}

async function readError(status: number, text: string): Promise<ToolError> {
  try {
    const j = JSON.parse(text) as { detail?: string | { msg?: string }[]; code?: string };
    const d = typeof j.detail === "string" ? j.detail : j.detail?.[0]?.msg;
    if (d) return new ToolError(d, j.code ?? (status === 429 ? "rate-limited" : status === 413 ? "too-large" : "server"));
  } catch {
    /* not JSON */
  }
  if (status === 429) return new ToolError("Too many requests. Please wait a minute and try again.", "rate-limited");
  if (status === 413) return new ToolError("This file is larger than the server allows.", "too-large");
  if (status >= 500) return new ToolError("The conversion server had a problem. Please try again shortly.", "server");
  return new ToolError(`Request failed (${status}).`, "server");
}

export interface UploadProgress {
  phase: "upload" | "processing" | "download";
  ratio: number;
}

/**
 * Uploads a file for conversion and returns the converted file.
 * Upload and download progress are reported; abort with the signal.
 */
export function convertOnServer(
  endpoint: string,
  file: File,
  fields: Record<string, string>,
  opts: { signal?: AbortSignal; onProgress?: (p: UploadProgress) => void } = {},
): Promise<{ blob: Blob; filename: string | null }> {
  if (!API_URL) {
    return Promise.reject(new ToolError("This tool needs the UniConvert processing server, which is not configured for this deployment.", "no-backend"));
  }
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_URL}${endpoint}`);
    xhr.responseType = "blob";
    xhr.timeout = 6 * 60_000;
    const form = new FormData();
    form.append("file", file, file.name);
    for (const [k, v] of Object.entries(fields)) form.append(k, v);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) opts.onProgress?.({ phase: "upload", ratio: e.loaded / e.total });
    };
    xhr.upload.onload = () => opts.onProgress?.({ phase: "processing", ratio: 0 });
    xhr.onprogress = (e) => {
      if (e.lengthComputable) opts.onProgress?.({ phase: "download", ratio: e.loaded / e.total });
    };
    xhr.onload = async () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        const cd = xhr.getResponseHeader("content-disposition") ?? "";
        const m = /filename\*=UTF-8''([^;]+)|filename="([^"]+)"/i.exec(cd);
        resolve({ blob: xhr.response as Blob, filename: m ? decodeURIComponent(m[1] ?? m[2]) : null });
      } else {
        const text = xhr.response instanceof Blob ? await xhr.response.text() : "";
        reject(await readError(xhr.status, text));
      }
    };
    xhr.onerror = () => reject(new ToolError("Could not reach the conversion server. It may be starting up after a period of inactivity. Try again in a minute.", "network"));
    xhr.ontimeout = () => reject(new ToolError("The conversion took too long and was stopped.", "timeout"));
    xhr.onabort = () => reject(new ToolError("Cancelled.", "cancelled"));
    opts.signal?.addEventListener("abort", () => xhr.abort(), { once: true });
    xhr.send(form);
  });
}

export async function apiJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!API_URL) throw new ToolError("The processing server is not configured for this deployment.", "no-backend");
  let res: Response;
  let text: string;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: { "content-type": "application/json", ...(init.headers ?? {}) },
    });
    text = await res.text();
  } catch (e) {
    if ((e as Error).name === "AbortError") throw new ToolError("Cancelled.", "cancelled");
    if ((e as Error).name === "TimeoutError") throw new ToolError("The processing server did not respond in time. Try again.", "timeout");
    throw new ToolError("A network error interrupted the connection to the processing server. Try again.", "network");
  }
  if (!res.ok) throw await readError(res.status, text);
  return JSON.parse(text) as T;
}

export async function inspectMedia<T>(url: string, signal: AbortSignal): Promise<T> {
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(120_000)]);
  const request = { method: "POST", body: JSON.stringify({ url }), signal: timeout };
  try {
    return await apiJson<T>("/api/media/inspect", request);
  } catch (error) {
    if (timeout.aborted || !(error instanceof ToolError) || !["network", "source-network"].includes(error.code)) throw error;
    await new Promise((resolve) => setTimeout(resolve, 500));
    if (timeout.aborted) throw error;
    return apiJson<T>("/api/media/inspect", request);
  }
}

/** Streams a download with progress into a Blob. */
export async function downloadWithProgress(
  url: string,
  signal: AbortSignal,
  onProgress: (received: number, total: number) => void,
  maxBytes = Infinity,
  expectedSize = 0,
) {
  const chunkSize = 4 * 1024 * 1024;
  if (expectedSize > maxBytes) throw new ToolError("This file is too large to import into your browser.", "too-large");
  if (expectedSize > chunkSize) {
    const parts: Blob[] = [];
    let filename: string | null = null;
    for (let offset = 0; offset < expectedSize; offset += chunkSize) {
      const end = Math.min(offset + chunkSize, expectedSize) - 1;
      for (let attempt = 0; ; attempt++) {
        try {
          const part = await readDownload(url, signal, (received) => onProgress(offset + received, expectedSize), end - offset + 1, {
            range: `bytes=${offset}-${end}`,
            contentRange: `bytes ${offset}-${end}/${expectedSize}`,
          });
          parts.push(part.blob);
          filename ??= part.filename;
          break;
        } catch (error) {
          if (attempt === 2 || signal.aborted || !(error instanceof ToolError) || error.code !== "network") throw error;
        }
      }
    }
    return { blob: new Blob(parts, { type: parts[0]?.type }), filename };
  }
  return readDownload(url, signal, onProgress, maxBytes);
}

async function readDownload(
  url: string,
  signal: AbortSignal,
  onProgress: (received: number, total: number) => void,
  maxBytes: number,
  byteRange?: { range: string; contentRange: string },
) {
  let res: Response;
  try {
    res = await fetch(url, { signal, headers: byteRange ? { Range: byteRange.range } : undefined });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw new ToolError("Cancelled.", "cancelled");
    throw new ToolError("The download was interrupted by a network error.", "network");
  }
  if (!res.ok || !res.body) throw await readError(res.status, await res.text().catch(() => ""));
  if (byteRange && (res.status !== 206 || res.headers.get("content-range") !== byteRange.contentRange)) {
    await res.body.cancel();
    throw new ToolError("The server returned an invalid download range. Try again after the server is updated.", "server");
  }
  const total = Number(res.headers.get("content-length")) || 0;
  const reader = res.body.getReader();
  if (total > maxBytes) {
    await reader.cancel();
    throw new ToolError("This file is too large to import into your browser.", "too-large");
  }
  const chunks: Uint8Array[] = [];
  let received = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.length;
      if (received > maxBytes) {
        await reader.cancel();
        throw new ToolError("This file is too large to import into your browser.", "too-large");
      }
      chunks.push(value);
      onProgress(received, total);
    }
  } catch (e) {
    if (e instanceof ToolError) throw e;
    if ((e as Error).name === "AbortError") throw new ToolError("Cancelled.", "cancelled");
    throw new ToolError("The download was interrupted.", "network");
  }
  if ((byteRange && received !== maxBytes) || (total && received !== total)) {
    throw new ToolError("The download ended before the whole file arrived.", "network");
  }
  const cd = res.headers.get("content-disposition") ?? "";
  const m = /filename\*=UTF-8''([^;]+)|filename="([^"]+)"/i.exec(cd);
  return {
    blob: new Blob(chunks as BlobPart[], { type: res.headers.get("content-type") ?? "application/octet-stream" }),
    filename: m ? decodeURIComponent(m[1] ?? m[2]) : null,
  };
}
