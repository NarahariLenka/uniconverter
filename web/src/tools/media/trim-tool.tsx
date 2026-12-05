"use client";
import { useRef, useState } from "react";
import { Scissors, RefreshCcw, AlertCircle, Square, Info } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Progress, Callout } from "@/components/ui/misc";
import { toast } from "@/components/toaster";
import { terminateFFmpeg } from "@/lib/media/ffmpeg";
import { baseName, sniffFile } from "@/lib/files";
import { markUsed } from "@/lib/store";
import { formatDuration, parseTimecode, cn } from "@/lib/utils";
import { MediaSource } from "./media-source";
import { Results } from "../framework/results";
import { useObjectUrl } from "../framework/preview";
import type { Output } from "../framework/types";
import { ffJob } from "./common";

const AUDIO_EXT: Record<string, string> = { mp3: "mp3", wav: "wav", ogg: "ogg", flac: "flac", aac: "aac", mp4: "m4a", webm: "webm" };

export function TrimTool({ slug, kind }: { slug: string; kind: "audio" | "video" }) {
  const [file, setFile] = useState<File | null>(null);
  const url = useObjectUrl(file);
  const media = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  const [duration, setDuration] = useState(0);
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(0);
  const [startText, setStartText] = useState("0:00");
  const [endText, setEndText] = useState("0:00");
  const [mode, setMode] = useState<"fast" | "precise">(kind === "audio" ? "fast" : "precise");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ ratio: number | null; label: string }>({ ratio: 0, label: "" });
  const [error, setError] = useState<string | null>(null);
  const [output, setOutput] = useState<Output | null>(null);
  const abort = useRef<AbortController | null>(null);

  const setS = (v: number) => {
    const c = Math.max(0, Math.min(v, (end || Infinity) - 0.1));
    setStart(c);
    setStartText(formatDuration(c) + (c % 1 ? `.${Math.round((c % 1) * 10)}` : ""));
    setOutput(null);
  };
  const setE = (v: number) => {
    const c = Math.min(duration || Infinity, Math.max(v, start + 0.1));
    setEnd(c);
    setEndText(formatDuration(c) + (c % 1 ? `.${Math.round((c % 1) * 10)}` : ""));
    setOutput(null);
  };

  const run = async () => {
    if (!file) return;
    if (end - start < 0.1) return setError("The clip must be at least 0.1 seconds long.");
    setError(null);
    setBusy(true);
    setOutput(null);
    markUsed(slug);
    const ac = new AbortController();
    abort.current = ac;
    const ctx = { signal: ac.signal, progress: (ratio: number | null, label?: string) => setProgress((p) => ({ ratio, label: label ?? p.label })) };
    const len = end - start;
    try {
      let out: Output;
      if (kind === "video") {
        const args = mode === "fast" ? ["-t", len.toFixed(3), "-c", "copy", "-avoid_negative_ts", "make_zero", "-movflags", "+faststart"] : ["-t", len.toFixed(3), "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart"];
        out = await ffJob(file, ctx, { ext: "mp4", durationHint: len, preInputArgs: ["-ss", start.toFixed(3)], args, suffix: "-trimmed" });
      } else {
        const k = await sniffFile(file);
        const ext = AUDIO_EXT[k] ?? "mp3";
        try {
          if (mode !== "fast") throw new Error("re-encode");
          out = await ffJob(file, ctx, { ext, durationHint: len, preInputArgs: ["-ss", start.toFixed(3)], args: ["-t", len.toFixed(3), "-vn", "-c:a", "copy"], suffix: "-trimmed" });
        } catch (e) {
          if (ac.signal.aborted) throw e;
          out = await ffJob(file, ctx, { ext: "mp3", durationHint: len, preInputArgs: ["-ss", start.toFixed(3)], args: ["-t", len.toFixed(3), "-vn", "-c:a", "libmp3lame", "-b:a", "192k"], suffix: "-trimmed" });
        }
      }
      setOutput(out);
      toast("success", "Trimmed", `Your ${formatDuration(len)} clip is ready.`);
    } catch (e) {
      if (!ac.signal.aborted) setError((e as Error).message);
      else toast("info", "Cancelled");
    } finally {
      setBusy(false);
      abort.current = null;
    }
  };

  if (!file)
    return (
      <div className="space-y-4">
        <Callout icon={<Info className="size-4 text-muted" />}>Runs on your device with FFmpeg (WebAssembly). The engine (~31 MB) downloads once on first use.</Callout>
        <MediaSource
          audioInput={kind === "audio"}
          accept={kind === "video" ? ["mp4", "webm", "avi", "ogg"] : ["mp3", "wav", "ogg", "flac", "aac", "mp4", "webm"]}
          acceptAttr={kind === "video" ? "video/*,.mkv,.mov" : "audio/*,.m4a,.aac,.flac,.ogg,.opus"}
          acceptLabel={kind === "video" ? "One video: MP4, MOV, WebM or MKV" : "One audio file: MP3, WAV, AAC, M4A, OGG or FLAC"}
          multiple={false}
          maxSizeMB={700}
          maxFiles={1}
          existing={0}
          onFiles={(f) => setFile(f[0])}
        />
      </div>
    );

  const pct = (v: number) => (duration ? (v / duration) * 100 : 0);
  const MediaTag = kind === "video" ? "video" : "audio";

  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-4 rounded-lg border border-line bg-surface p-4">
          {url && (
            <MediaTag
              ref={media}
              src={url}
              controls
              preload="metadata"
              className={cn("w-full rounded-md", kind === "video" && "max-h-[55dvh] bg-black")}
              onLoadedMetadata={(e) => {
                const d = e.currentTarget.duration;
                if (Number.isFinite(d)) {
                  setDuration(d);
                  setEnd(d);
                  setEndText(formatDuration(d));
                } else setError("Your browser cannot preview this file, but you can still type start and end times.");
              }}
              onError={() => setError("Your browser cannot preview this file format. You can still type start and end times; the converter supports more formats than the player.")}
            />
          )}
          {duration > 0 && (
            <div className="space-y-2">
              <div className="relative h-2 rounded-full bg-surface-2" aria-hidden="true">
                <div className="absolute inset-y-0 rounded-full bg-ink-2" style={{ left: `${pct(start)}%`, width: `${pct(end) - pct(start)}%` }} />
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="text-[12px] text-muted">
                  Start
                  <input type="range" min={0} max={duration} step={0.1} value={start} onChange={(e) => setS(Number(e.target.value))} className="w-full" aria-label="Start position" />
                </label>
                <label className="text-[12px] text-muted">
                  End
                  <input type="range" min={0} max={duration} step={0.1} value={end} onChange={(e) => setE(Number(e.target.value))} className="w-full" aria-label="End position" />
                </label>
              </div>
            </div>
          )}
        </div>

        <aside className="h-fit space-y-4 rounded-lg border border-line bg-surface p-5">
          <div className="grid grid-cols-2 gap-3">
            {(
              [
                ["Start", startText, setStartText, setS],
                ["End", endText, setEndText, setE],
              ] as const
            ).map(([label, text, setText, commit]) => (
              <div key={label}>
                <label className="text-[13px] font-medium text-ink-2" htmlFor={`t-${label}`}>
                  {label}
                </label>
                <input
                  id={`t-${label}`}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  onBlur={() => {
                    const v = parseTimecode(text);
                    if (Number.isFinite(v)) commit(v);
                    else setError(`${label} time must look like 1:23 or 83.5`);
                  }}
                  className="mt-1 h-10 w-full rounded-md border border-line bg-surface px-3 font-mono text-sm text-ink outline-none focus:border-line-strong"
                  inputMode="decimal"
                />
                <button type="button" className="mt-1.5 text-[12px] font-medium text-brand hover:underline disabled:opacity-50" disabled={!duration} onClick={() => media.current && commit(media.current.currentTime)}>
                  Use current position
                </button>
              </div>
            ))}
          </div>
          <p className="text-[13px] text-ink-2">
            Clip length: <span className="font-mono font-medium text-ink">{formatDuration(Math.max(0, end - start))}</span>
          </p>
          <fieldset>
            <legend className="mb-1.5 text-[13px] font-medium text-ink-2">Mode</legend>
            <div className="flex gap-1 rounded-md border border-line bg-surface-2 p-1">
              {(["fast", "precise"] as const).map((m) => (
                <button key={m} type="button" onClick={() => setMode(m)} aria-pressed={mode === m} className={cn("flex-1 rounded-lg py-1.5 text-[13px] font-medium", mode === m ? "bg-surface text-ink" : "text-muted")}>
                  {m === "fast" ? "Fast (copy)" : "Precise (re-encode)"}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[12px] text-muted">{mode === "fast" ? "No quality loss and very quick, but cuts snap to the nearest keyframe." : "Frame-accurate cut. Slower because the clip is re-encoded."}</p>
          </fieldset>
          {error && (
            <p role="alert" className="flex gap-2 text-[13px] text-danger">
              <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> {error}
            </p>
          )}
          {busy ? (
            <div className="space-y-2" aria-live="polite">
              <p className="text-[13px] font-medium text-ink">{progress.label || "Working…"}</p>
              <Progress value={progress.ratio} label="Trimming" />
              <Button variant="danger" className="w-full" onClick={() => { abort.current?.abort(); terminateFFmpeg(); }}>
                <Square className="size-3.5 fill-current" aria-hidden="true" /> Cancel
              </Button>
            </div>
          ) : (
            <Button variant="brand" size="lg" className="w-full" onClick={run} disabled={end <= start}>
              <Scissors className="size-4" aria-hidden="true" /> Trim {kind}
            </Button>
          )}
          <Button variant="ghost" size="sm" className="w-full" disabled={busy} onClick={() => { setFile(null); setOutput(null); setDuration(0); setError(null); }}>
            <RefreshCcw className="size-3.5" aria-hidden="true" /> Choose another file
          </Button>
        </aside>
      </div>
      {output && <Results outputs={[{ ...output, name: output.name || `${baseName(file.name)}-trimmed` }]} inputs={[file]} zipName="trim.zip" />}
    </div>
  );
}
