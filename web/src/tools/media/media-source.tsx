"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/misc";
import { API_URL, apiJson, downloadWithProgress, inspectMedia } from "@/lib/api";
import { detectPlatform, parseUrl } from "@/lib/platforms";
import { formatBytes, formatDuration } from "@/lib/utils";
import { Dropzone, validateFiles, type DropzoneProps } from "../framework/dropzone";
import { OfficialMediaOption, platformHint } from "./platform-help";

interface MediaInfo {
  platform: { id: string; name: string };
  info: { title: string; duration: number | null; thumbnail: string | null; is_live: boolean };
  policy: { status: string; reason: string };
  formats: { heights: number[]; audio: boolean; direct: { content_type: string | null; size: number | null } | null };
}

interface ImportJob {
  status: "queued" | "downloading" | "processing" | "ready" | "error" | "cancelled";
  progress: number | null;
  size: number | null;
  range_download?: boolean;
  filename: string | null;
  error: string | null;
}

const MB = 1024 * 1024;

export function MediaSource({ audioInput, ...dropzone }: DropzoneProps & { audioInput?: boolean }) {
  const id = useId();
  const [mode, setMode] = useState<"file" | "url">("file");
  const [url, setUrl] = useState("");
  const [metadata, setMetadata] = useState<MediaInfo | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const operation = useRef<AbortController | null>(null);
  const maxBytes = Math.min(dropzone.maxSizeMB, 50) * MB;
  const acceptsAudio = audioInput ?? dropzone.acceptAttr.startsWith("audio/");
  const platform = metadata?.platform ?? detectPlatform(url);
  const unavailable = !API_URL || !!error || metadata?.policy.status === "blocked" || !!metadata?.info.is_live;

  useEffect(() => () => operation.current?.abort(), []);

  async function fetchMedia() {
    if (operation.current) return;
    const parsed = parseUrl(url);
    if (!parsed) {
      setError("Enter a valid HTTP or HTTPS media link.");
      return;
    }
    const ac = new AbortController();
    operation.current = ac;
    setError("");
    setProgress(null);
    let jobId: string | undefined;
    try {
      if (!metadata) {
        setStatus("Checking media information…");
        const result = await inspectMedia<MediaInfo>(parsed.href, ac.signal);
        if (!ac.signal.aborted) setMetadata(result);
        return;
      }
      if (!confirmed || metadata.policy.status === "blocked" || metadata.info.is_live) return;
      const direct = metadata.formats.direct;
      if (direct?.size && direct.size > maxBytes) {
        throw new Error(`This file exceeds the ${formatBytes(maxBytes)} browser import limit.`);
      }
      if (!acceptsAudio && direct?.content_type?.startsWith("audio/")) {
        throw new Error("This tool requires a video file.");
      }
      const kind = !direct && acceptsAudio && metadata.formats.heights.length === 0 ? "audio" : "video";
      setStatus("Starting media import…");
      // Wait for the job ID even if cancellation occurs during creation so it can be deleted.
      const job = await apiJson<{ id: string }>("/api/media/jobs", {
        method: "POST",
        body: JSON.stringify({ url: parsed.href, kind, height: kind === "video" ? metadata.formats.heights[0] : undefined, attest: confirmed, max_bytes: maxBytes }),
        signal: AbortSignal.timeout(120_000),
      });
      jobId = job.id;
      const path = `/api/media/jobs/${job.id}`;
      let latest: ImportJob;
      for (;;) {
        if (ac.signal.aborted) return;
        latest = await apiJson<ImportJob>(path, { signal: ac.signal });
        if (latest.status === "ready") break;
        if (latest.status === "error" || latest.status === "cancelled") {
          throw new Error(latest.error || "The media import stopped. Try again.");
        }
        setStatus(latest.status === "queued" ? "Waiting for the server…" : latest.status === "processing" ? "Preparing media…" : "Fetching media…");
        setProgress(latest.status === "downloading" ? latest.progress : null);
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
      if (latest.size && latest.size > maxBytes) {
        throw new Error(`This file exceeds the ${formatBytes(maxBytes)} browser import limit.`);
      }
      setStatus("Transferring media to your device…");
      setProgress(null);
      const { blob, filename } = await downloadWithProgress(`${API_URL}${path}/file`, ac.signal, (received, total) => {
        setProgress(total ? received / total : null);
      }, maxBytes, latest.range_download ? latest.size ?? 0 : 0);
      const file = new File([blob], filename ?? latest.filename ?? "media", { type: blob.type });
      const result = await validateFiles([file], dropzone);
      if (result.errors.length) throw new Error(result.errors[0]);
      if (ac.signal.aborted) return;
      dropzone.onFiles(result.ok);
      setMetadata(null);
      setUrl("");
      setConfirmed(false);
      setMode("file");
    } catch (err) {
      if (!ac.signal.aborted) setError(err instanceof Error ? err.message : "Media import failed. Try again.");
    } finally {
      if (jobId) void apiJson(`/api/media/jobs/${jobId}`, { method: "DELETE", signal: AbortSignal.timeout(10_000) }).catch(() => {});
      operation.current = null;
      setStatus("");
    }
  }

  return (
    <div className="space-y-3">
      <div role="group" aria-label="Media input" className="flex flex-wrap gap-2">
        <Button variant="secondary" type="button" aria-pressed={mode === "file"} disabled={!!status} onClick={() => setMode("file")}>Upload File</Button>
        <Button variant="secondary" type="button" aria-pressed={mode === "url"} disabled={!!status} onClick={() => setMode("url")}>Paste URL</Button>
      </div>
      {mode === "file" ? <Dropzone {...dropzone} /> : (
        <form className="space-y-3 rounded-lg border border-line bg-surface p-4" onSubmit={(event) => { event.preventDefault(); void fetchMedia(); }}>
          <label htmlFor={id} className="block text-sm font-medium">Media URL</label>
          <input id={id} value={url} onChange={(event) => { setUrl(event.target.value); setError(""); }} inputMode="url" autoComplete="off" spellCheck={false} disabled={!!status || !!metadata} className="w-full rounded-md border border-line bg-bg px-3 py-2" placeholder="https://…" aria-describedby={platform && !metadata ? `${id}-source` : undefined} />
          {platform && !metadata && <p id={`${id}-source`} className="text-xs text-muted">{platformHint(platform)}</p>}
          {metadata && (
            <div className="space-y-2 text-sm">
              <div className="flex items-start gap-3">
                {metadata.info.thumbnail && (
                  // eslint-disable-next-line @next/next/no-img-element -- platform-hosted thumbnail
                  <img src={metadata.info.thumbnail} alt="" referrerPolicy="no-referrer" className="aspect-video w-20 rounded object-cover" />
                )}
                <div>
                  <p className="break-words font-medium">{metadata.info.title}</p>
                  <p className="text-muted">{[
                    metadata.platform.name,
                    metadata.info.duration === null ? null : formatDuration(metadata.info.duration),
                    metadata.formats.direct?.content_type,
                    metadata.formats.direct?.size ? formatBytes(metadata.formats.direct.size) : null,
                    metadata.formats.heights[0] ? `${metadata.formats.heights[0]}p available` : null,
                  ].filter(Boolean).join(" · ")}</p>
                </div>
              </div>
              {metadata.info.is_live && <p>Live media cannot be imported.</p>}
              <p>{metadata.policy.reason}</p>
              {metadata.policy.status !== "blocked" && !metadata.info.is_live && (
                <label className="flex items-start gap-2">
                  <input className="mt-1" type="checkbox" checked={confirmed} disabled={!!status} onChange={(event) => setConfirmed(event.target.checked)} />
                  <span>I own this media or have permission to download and process it under the platform’s terms.</span>
                </label>
              )}
            </div>
          )}
          {!API_URL && <p role="status">URL import requires the UniConvert processing server.</p>}
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          {unavailable && !status && (
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <OfficialMediaOption platformId={platform?.id} />
              <Button type="button" variant="secondary" onClick={() => setMode("file")}>Upload a file instead</Button>
            </div>
          )}
          {status && <div aria-live="polite" className="space-y-2 text-sm"><p>{status}</p><Progress value={progress} label={status} /></div>}
          <div className="flex flex-wrap gap-2">
            {status ? <Button type="button" variant="secondary" onClick={() => { operation.current?.abort(); setStatus("Cancelling…"); }}>Cancel</Button> : (
              <>
                <Button type="submit" variant="primary" disabled={!API_URL || !url.trim() || (!!metadata && (!confirmed || metadata.policy.status === "blocked" || metadata.info.is_live))}>
                  {error ? "Try Again" : metadata ? "Import Media" : "Fetch Media"}
                </Button>
                {metadata && <Button type="button" variant="secondary" onClick={() => { setMetadata(null); setConfirmed(false); setError(""); }}>Change URL</Button>}
              </>
            )}
          </div>
        </form>
      )}
    </div>
  );
}
