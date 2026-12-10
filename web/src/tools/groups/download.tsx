"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Link2, Search, Download, Square, ShieldCheck, ShieldAlert, ShieldX, ExternalLink, Clock, User, Music, Film, RotateCcw, ClipboardPaste, AlertCircle } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Badge, Progress, Skeleton, Callout } from "@/components/ui/misc";
import { toast } from "@/components/toaster";
import { apiJson, API_URL, downloadWithProgress, inspectMedia } from "@/lib/api";
import { detectPlatform, parseUrl } from "@/lib/platforms";
import { downloadBlob } from "@/lib/files";
import { markUsed } from "@/lib/store";
import { formatBytes, formatDuration, cn } from "@/lib/utils";
import { ServerStatus, useServerReady } from "../framework/server-status";
import { OfficialMediaOption, platformHint } from "../media/platform-help";

interface Inspect {
  platform: { id: string; name: string };
  policy: { status: "allowed" | "attestation" | "blocked"; reason: string; alternatives: { label: string; url: string }[] };
  info: { title: string; duration: number | null; thumbnail: string | null; uploader: string | null; license: string | null; webpage_url: string; is_live: boolean };
  formats: { heights: number[]; audio: boolean; direct: { content_type: string | null; size: number | null } | null };
}

interface Job {
  id: string;
  status: "queued" | "downloading" | "processing" | "ready" | "error" | "cancelled";
  progress: number | null;
  downloaded_bytes: number;
  total_bytes: number | null;
  speed: number | null;
  eta: number | null;
  error: string | null;
  filename: string | null;
  size: number | null;
  range_download?: boolean;
}

type Phase = "idle" | "inspecting" | "inspected" | "server" | "transfer" | "done";

export default function DownloadGroup({ slug }: { slug: string }) {
  const [url, setUrl] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [data, setData] = useState<Inspect | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [choice, setChoice] = useState<string>("best");
  const [audioBitrate, setAudioBitrate] = useState(192);
  const [attest, setAttest] = useState(false);
  const [job, setJob] = useState<Job | null>(null);
  const [transfer, setTransfer] = useState<{ received: number; total: number } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const server = useServerReady(true);
  const detected = url.trim() ? detectPlatform(url) : null;

  useEffect(() => () => abortRef.current?.abort(), []);

  const inspect = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (abortRef.current) return;
    setError(null);
    setData(null);
    setJob(null);
    const parsed = parseUrl(url);
    if (!parsed) return setError("Enter a valid http(s) link, e.g. https://vimeo.com/123456.");
    if (detected?.id === "unknown") return setError("Try a direct audio or video file link.");
    const ac = new AbortController();
    abortRef.current = ac;
    setPhase("inspecting");
    try {
      const res = await inspectMedia<Inspect>(parsed.href, ac.signal);
      if (ac.signal.aborted) return;
      setData(res);
      setChoice(res.formats.direct ? "best" : res.formats.heights.length ? String(res.formats.heights[0]) : res.formats.audio ? "audio" : "best");
      setAttest(false);
      setPhase("inspected");
    } catch (err) {
      if (ac.signal.aborted) return;
      setError((err as Error).message);
      setPhase("idle");
    } finally {
      if (abortRef.current === ac) abortRef.current = null;
    }
  };

  const start = async () => {
    if (!data || abortRef.current) return;
    setError(null);
    markUsed(slug);
    const ac = new AbortController();
    abortRef.current = ac;
    setPhase("server");
    setJob(null);
    let jobId: string | undefined;
    try {
      const kind = choice === "audio" ? "audio" : "video";
      const created = await apiJson<{ id: string }>("/api/media/jobs", {
        method: "POST",
        body: JSON.stringify({
          url, kind, height: kind === "video" && choice !== "best" ? Number(choice) : null,
          attest, audio_bitrate: kind === "audio" ? audioBitrate : undefined,
        }),
        signal: AbortSignal.timeout(120_000),
      });
      jobId = created.id;
      // Poll the server-side job.
      let j: Job;
      for (;;) {
        if (ac.signal.aborted) throw new DOMException("aborted", "AbortError");
        j = await apiJson<Job>(`/api/media/jobs/${created.id}`, { signal: ac.signal });
        setJob(j);
        if (j.status === "ready") break;
        if (j.status === "error") throw new Error(j.error ?? "The download failed.");
        if (j.status === "cancelled") throw new DOMException("aborted", "AbortError");
        await new Promise((r) => setTimeout(r, 1000));
      }
      setPhase("transfer");
      const { blob, filename } = await downloadWithProgress(`${API_URL}/api/media/jobs/${created.id}/file`, ac.signal, (received, total) => setTransfer({ received, total: total || j.size || 0 }), undefined, j.range_download ? j.size ?? 0 : 0);
      downloadBlob(blob, filename ?? j.filename ?? "download.mp4");
      setPhase("done");
      toast("success", "Download complete", filename ?? undefined);
    } catch (err) {
      const aborted = ac.signal.aborted || (err as Error).name === "AbortError" || (err as { code?: string }).code === "cancelled";
      if (aborted) {
        toast("info", "Download cancelled");
        setPhase("inspected");
      } else {
        setError((err as Error).message);
        setPhase("inspected");
      }
    } finally {
      if (jobId) void apiJson(`/api/media/jobs/${jobId}`, { method: "DELETE", signal: AbortSignal.timeout(10_000) }).catch(() => {});
      abortRef.current = null;
      setTransfer(null);
    }
  };

  const cancel = () => {
    abortRef.current?.abort();
  };

  const reset = () => {
    setUrl("");
    setData(null);
    setJob(null);
    setError(null);
    setPhase("idle");
  };

  const changeUrl = (value: string) => {
    if (phase === "inspecting") {
      abortRef.current?.abort();
      abortRef.current = null;
    }
    setUrl(value);
    setData(null);
    setError(null);
    setPhase("idle");
  };

  const blocked = data?.policy.status === "blocked";
  const hasOutput = !!data && (!!data.formats.direct || data.formats.heights.length > 0 || data.formats.audio);
  const needsAttest = data?.policy.status === "attestation";
  const busy = phase === "server" || phase === "transfer";

  return (
    <div className="space-y-5">
      <ServerStatus engine="ytdlp" />

      <form onSubmit={inspect} className="rounded-lg border border-line bg-surface p-4 sm:p-5">
        <label htmlFor="media-url" className="text-[13px] font-medium text-ink-2">
          Video link
        </label>
        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Link2 className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
            <input
              id="media-url"
              type="url"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              value={url}
              onChange={(e) => changeUrl(e.target.value)}
              placeholder="https://vimeo.com/… or a direct .mp4 link"
              className="h-12 w-full rounded-md border border-line bg-surface pl-10 pr-3 text-[15px] text-ink outline-none focus:border-line-strong"
              disabled={busy}
              aria-describedby="platform-hint"
            />
          </div>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="secondary"
              size="lg"
              onClick={async () => {
                try {
                  const value = (await navigator.clipboard.readText()).trim();
                  if (!abortRef.current) changeUrl(value);
                } catch {
                  toast("info", "Clipboard access was blocked", "Paste the link with Ctrl+V instead.");
                }
              }}
              disabled={busy || phase === "inspecting"}
              aria-label="Paste link from clipboard"
            >
              <ClipboardPaste className="size-4" aria-hidden="true" />
            </Button>
            <Button type="submit" variant="primary" size="lg" loading={phase === "inspecting"} disabled={busy || !url.trim() || server === "unconfigured"} className="flex-1 sm:flex-none">
              <Search className="size-4" aria-hidden="true" /> Analyse
            </Button>
          </div>
        </div>
        <p id="platform-hint" className="mt-2 text-[12px] text-muted">
          {platformHint(data?.platform ?? detected)}
        </p>
      </form>

      {error && (
        <div role="alert" className="flex gap-2.5 rounded-md border border-danger/45 bg-surface p-4 text-sm text-ink-2">
          <AlertCircle className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden="true" />
          <div className="space-y-2">
            <p>{error}</p>
            <UrlAlternatives platformId={(data?.platform ?? detected)?.id} />
          </div>
        </div>
      )}
      {server === "unconfigured" && !error && <UrlAlternatives />}

      {phase === "inspecting" && (
        <div className="flex gap-4 rounded-lg border border-line bg-surface p-5">
          <Skeleton className="aspect-video w-48 shrink-0" />
          <div className="flex-1 space-y-3">
            <Skeleton className="h-5 w-3/4" />
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-10 w-full" />
          </div>
        </div>
      )}

      {data && phase !== "inspecting" && (
        <section className=" overflow-hidden rounded-lg border border-line bg-surface" aria-label="Media details">
          <div className="flex flex-col gap-5 p-5 sm:flex-row">
            <div className="relative aspect-video w-full shrink-0 overflow-hidden rounded-md bg-surface-2 sm:w-64">
              {data.info.thumbnail ? (
                // eslint-disable-next-line @next/next/no-img-element -- remote thumbnail from the platform's CDN
                <img src={data.info.thumbnail} alt="" referrerPolicy="no-referrer" className="size-full object-cover" />
              ) : (
                <div className="flex size-full items-center justify-center text-muted">
                  <Film className="size-8" aria-hidden="true" />
                </div>
              )}
              {data.info.duration ? <span className="absolute bottom-2 right-2 rounded-md bg-black/75 px-1.5 py-0.5 font-mono text-[11px] text-white">{formatDuration(data.info.duration)}</span> : null}
            </div>
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge>{data.platform.name}</Badge>
                {data.info.license && <Badge tone="success">{data.info.license}</Badge>}
                {data.info.is_live && <Badge tone="danger">Live</Badge>}
              </div>
              <h2 className="line-clamp-2 text-lg font-semibold leading-snug text-ink">{data.info.title}</h2>
              <p className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted">
                {data.info.uploader && (
                  <span className="flex items-center gap-1">
                    <User className="size-3.5" aria-hidden="true" /> {data.info.uploader}
                  </span>
                )}
                {data.info.duration ? (
                  <span className="flex items-center gap-1">
                    <Clock className="size-3.5" aria-hidden="true" /> {formatDuration(data.info.duration)}
                  </span>
                ) : null}
                {data.formats.direct?.size ? <span>{formatBytes(data.formats.direct.size)}</span> : null}
              </p>
            </div>
          </div>

          <div className="border-t border-line p-5">
            <PolicyBanner policy={data.policy} showAlternatives={!error && hasOutput && !data.info.is_live && data.platform.id !== "youtube"} />
            {blocked && !error && (
              <div className="mt-3"><UrlAlternatives platformId={data.platform.id} /></div>
            )}

            {!blocked && (
              <div className="mt-5 space-y-4">
                {hasOutput ? (
                  <fieldset disabled={busy}>
                    <legend className="mb-2 text-[13px] font-medium text-ink-2">Format & quality</legend>
                    <div className="flex flex-wrap gap-2">
                      {data.formats.heights.map((h) => (
                        <ChoiceChip key={h} checked={choice === String(h)} onSelect={() => setChoice(String(h))} icon={<Film className="size-3.5" aria-hidden="true" />}>
                          MP4 · {h}p
                        </ChoiceChip>
                      ))}
                      {data.formats.direct && (
                        <ChoiceChip checked={choice === "best"} onSelect={() => setChoice("best")} icon={<Download className="size-3.5" aria-hidden="true" />}>
                          Original file
                        </ChoiceChip>
                      )}
                      {data.formats.audio && (
                        <ChoiceChip checked={choice === "audio"} onSelect={() => setChoice("audio")} icon={<Music className="size-3.5" aria-hidden="true" />}>
                          Audio only · MP3
                        </ChoiceChip>
                      )}
                    </div>
                    {choice === "audio" && (
                      <label className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                        MP3 bitrate
                        <select value={audioBitrate} onChange={(event) => setAudioBitrate(Number(event.target.value))} className="rounded-md border border-line bg-surface px-2 py-1">
                          {[128, 192, 256].map((bitrate) => <option key={bitrate} value={bitrate}>{bitrate} kbps</option>)}
                        </select>
                        {data.info.duration ? <span className="text-muted">About {formatBytes(data.info.duration * audioBitrate * 125)}</span> : null}
                      </label>
                    )}
                  </fieldset>
                ) : <p className="text-sm text-muted">This source has no downloadable format within the server’s quality limits.</p>}

                {needsAttest && (
                  <label className="flex cursor-pointer items-start gap-3 rounded-md border border-line bg-surface-2/60 p-4 text-[13.5px] text-ink-2">
                    <input type="checkbox" className="mt-0.5 size-4" checked={attest} onChange={(e) => setAttest(e.target.checked)} disabled={busy} />
                    <span>
                      I confirm that I own this content or have the rights holder&apos;s permission to download it, and that downloading it does not violate the platform&apos;s terms or applicable law.
                    </span>
                  </label>
                )}

                {busy ? (
                  <div className="space-y-2.5" aria-live="polite">
                    <div className="flex items-center justify-between text-[13px]">
                      <span className="font-medium text-ink">
                        {phase === "transfer"
                          ? "Saving to your device…"
                          : job?.status === "processing"
                            ? "Merging and converting on the server…"
                            : job?.status === "downloading"
                              ? "Fetching on the server…"
                              : "Preparing…"}
                      </span>
                      <span className="font-mono text-muted tabular-nums">
                        {phase === "transfer" && transfer
                          ? `${formatBytes(transfer.received)}${transfer.total ? ` / ${formatBytes(transfer.total)}` : ""}`
                          : job?.progress != null
                            ? `${Math.round(job.progress * 100)}%${job.speed ? ` · ${formatBytes(job.speed)}/s` : ""}`
                            : ""}
                      </span>
                    </div>
                    <Progress
                      value={phase === "transfer" ? (transfer?.total ? transfer.received / transfer.total : null) : job?.status === "processing" ? null : (job?.progress ?? null)}
                      label="Download progress"
                    />
                    <Button variant="danger" onClick={cancel} className="w-full sm:w-auto">
                      <Square className="size-3.5 fill-current" aria-hidden="true" /> Cancel download
                    </Button>
                  </div>
                ) : phase === "done" ? (
                  <div className="flex flex-wrap items-center gap-3">
                    <p className="text-sm font-medium text-success">Saved to your downloads folder.</p>
                    <Button variant="secondary" onClick={reset}>
                      <RotateCcw className="size-4" aria-hidden="true" /> Download another
                    </Button>
                  </div>
                ) : (
                  <Button variant="brand" size="lg" onClick={start} disabled={!hasOutput || (needsAttest && !attest) || data.info.is_live}>
                    <Download className="size-4" aria-hidden="true" /> Download
                  </Button>
                )}
                {data.info.is_live && <p className="text-[13px] text-muted">Live streams cannot be downloaded.</p>}
                {!error && (!hasOutput || data.info.is_live) && <UrlAlternatives platformId={data.platform.id} />}
              </div>
            )}
          </div>
        </section>
      )}

      {phase === "idle" && !data && (
        <Callout title="What this tool will and won't do" icon={<ShieldCheck className="size-4 text-success" />}>
          It downloads public media that you own or are permitted to save. It never uses logins or cookies, and never bypasses paywalls, private-account restrictions or DRM. YouTube videos are only downloadable when the uploader has published them under a Creative Commons licence.
        </Callout>
      )}
    </div>
  );
}

function ChoiceChip({ checked, onSelect, icon, children }: { checked: boolean; onSelect: () => void; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <label className={cn("flex cursor-pointer items-center gap-2 rounded-md border px-3.5 py-2 text-[13px] font-medium transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-[var(--ring)]", checked ? "border-ink bg-ink text-bg" : "border-line text-ink-2 hover:border-line-strong")}>
      <input type="radio" name="format" className="sr-only" checked={checked} onChange={onSelect} />
      {icon}
      {children}
    </label>
  );
}

function UrlAlternatives({ platformId }: { platformId?: string }) {
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm">
      <OfficialMediaOption platformId={platformId} />
      <Link href="/tools/video-converter" className="font-medium text-ink underline underline-offset-2">
        Upload a file in Video Converter
      </Link>
    </div>
  );
}

function PolicyBanner({ policy, showAlternatives }: { policy: Inspect["policy"]; showAlternatives: boolean }) {
  const tone = policy.status === "allowed" ? "success" : policy.status === "attestation" ? "neutral" : "warning";
  const Icon = policy.status === "allowed" ? ShieldCheck : policy.status === "attestation" ? ShieldAlert : ShieldX;
  return (
    <Callout
      tone={tone}
      title={policy.status === "blocked" ? "Download not available for this video" : policy.status === "allowed" ? "Download permitted" : "Permission required"}
      icon={<Icon className={cn("size-4", policy.status === "allowed" ? "text-success" : policy.status === "blocked" ? "text-warning" : "text-ink-2")} />}
    >
      <p>{policy.reason}</p>
      {showAlternatives && policy.alternatives.length > 0 && (
        <ul className="mt-2 space-y-1">
          {policy.alternatives.map((a) => (
            <li key={a.url}>
              <a href={a.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium">
                {a.label} <ExternalLink className="size-3" aria-hidden="true" />
              </a>
            </li>
          ))}
        </ul>
      )}
    </Callout>
  );
}
