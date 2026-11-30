"use client";
import { runFFmpeg, probeDuration, terminateFFmpeg } from "@/lib/media/ffmpeg";
import { sniffFile, baseName } from "@/lib/files";
import { ToolError } from "@/lib/pdf/client";
import type { Ctx, Output } from "../framework/types";

/** Fixed, safe input names derived from the detected container — never from user input. */
export async function inputNameFor(file: File): Promise<string> {
  const kind = await sniffFile(file);
  const ext: Record<string, string> = { mp4: "mp4", webm: "webm", avi: "avi", mp3: "mp3", wav: "wav", ogg: "ogg", flac: "flac", aac: "aac" };
  if (!ext[kind]) throw new ToolError("This file is not a supported audio or video format.", "bad-input");
  return `input.${ext[kind]}`;
}

export const MIME: Record<string, string> = {
  mp3: "audio/mpeg",
  wav: "audio/wav",
  m4a: "audio/mp4",
  aac: "audio/aac",
  ogg: "audio/ogg",
  flac: "audio/flac",
  mka: "audio/x-matroska",
  mp4: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  mkv: "video/x-matroska",
  gif: "image/gif",
};

export const AUDIO_CODEC: Record<string, string[]> = {
  mp3: ["-c:a", "libmp3lame"],
  wav: ["-c:a", "pcm_s16le"],
  m4a: ["-c:a", "aac"],
  aac: ["-c:a", "aac", "-f", "adts"],
  ogg: ["-c:a", "libvorbis"],
  flac: ["-c:a", "flac"],
};

/** Wires cancellation to the engine (ffmpeg.wasm can only be stopped by terminating it). */
export function bindCancel(ctx: Ctx) {
  const stop = () => terminateFFmpeg();
  ctx.signal.addEventListener("abort", stop, { once: true });
  return () => ctx.signal.removeEventListener("abort", stop);
}

export async function ffJob(
  file: File,
  ctx: Ctx,
  o: { ext: string; args: string[]; preInputArgs?: string[]; durationHint?: number; suffix?: string; name?: string },
): Promise<Output> {
  const unbind = bindCancel(ctx);
  try {
    const duration = o.durationHint ?? (await probeDuration(file));
    const data = await runFFmpeg({
      input: file,
      inputName: await inputNameFor(file),
      outputName: `output.${o.ext}`,
      args: o.args,
      preInputArgs: o.preInputArgs,
      durationHint: Number.isFinite(duration) && duration > 0 ? duration : undefined,
      onProgress: (r) => ctx.progress(r, `Processing… ${Math.round(r * 100)}%`),
      onStage: (msg, p) => ctx.progress(p ?? null, msg),
    });
    return {
      name: o.name ?? `${baseName(file.name)}${o.suffix ?? ""}.${o.ext}`,
      blob: new Blob([data as BlobPart], { type: MIME[o.ext] ?? "application/octet-stream" }),
    };
  } catch (e) {
    if (ctx.signal.aborted) throw new ToolError("Cancelled.", "cancelled");
    throw e;
  } finally {
    unbind();
  }
}
