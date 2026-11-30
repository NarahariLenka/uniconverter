"use client";
import { useEffect, useRef, useState } from "react";
import { RefreshCcw, Crop as CropIcon, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/toaster";
import { transformImage, imageSize, EXT, type OutputFormat } from "@/lib/image/ops";
import { baseName, KIND_GROUPS, sniffFile } from "@/lib/files";
import { markUsed } from "@/lib/store";
import { clamp, cn } from "@/lib/utils";
import { Dropzone } from "../framework/dropzone";
import { Results } from "../framework/results";
import type { Output } from "../framework/types";

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
type Handle = "move" | "nw" | "ne" | "sw" | "se";

const RATIOS = [
  { label: "Free", value: 0 },
  { label: "1:1", value: 1 },
  { label: "4:3", value: 4 / 3 },
  { label: "3:2", value: 3 / 2 },
  { label: "16:9", value: 16 / 9 },
  { label: "9:16", value: 9 / 16 },
];

function fitRatio(nat: { width: number; height: number }, ratio: number): Rect {
  if (!ratio) return { x: nat.width * 0.1, y: nat.height * 0.1, w: nat.width * 0.8, h: nat.height * 0.8 };
  let w = nat.width * 0.8;
  let h = w / ratio;
  if (h > nat.height * 0.8) {
    h = nat.height * 0.8;
    w = h * ratio;
  }
  return { x: (nat.width - w) / 2, y: (nat.height - h) / 2, w, h };
}

export function CropTool({ slug }: { slug: string }) {
  const [file, setFile] = useState<File | null>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [nat, setNat] = useState<{ width: number; height: number } | null>(null);
  const [rect, setRect] = useState<Rect | null>(null);
  const [ratio, setRatio] = useState(0);
  const [format, setFormat] = useState<OutputFormat>("jpeg");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [output, setOutput] = useState<Output | null>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const drag = useRef<{ handle: Handle; startX: number; startY: number; start: Rect; scale: number } | null>(null);

  useEffect(() => {
    if (!file) return;
    let url: string | null = null;
    let cancelled = false;
    (async () => {
      try {
        const kind = await sniffFile(file);
        const size = await imageSize(file);
        // HEIC can't be shown by most browsers — display a decoded PNG instead.
        const display = kind === "heic" ? (await transformImage(file, { format: "png", quality: 1 })).blob : file;
        if (cancelled) return;
        url = URL.createObjectURL(display);
        setSrc(url);
        setNat(size);
        setRect(fitRatio(size, 0));
        setFormat(kind === "png" ? "png" : kind === "webp" ? "webp" : "jpeg");
      } catch (e) {
        if (!cancelled) {
          setError((e as Error).message);
          setFile(null);
        }
      }
    })();
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [file]);

  const setAspect = (r: number) => {
    setRatio(r);
    if (nat) setRect(fitRatio(nat, r));
    setOutput(null);
  };

  const onPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    const handle = e.currentTarget.dataset.handle as Handle | undefined;
    if (!handle || !rect || !imgRef.current || !nat) return;
    e.preventDefault();
    e.stopPropagation();
    (e.target as Element).setPointerCapture(e.pointerId);
    drag.current = { handle, startX: e.clientX, startY: e.clientY, start: rect, scale: nat.width / imgRef.current.clientWidth };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || !nat) return;
    const dx = (e.clientX - d.startX) * d.scale;
    const dy = (e.clientY - d.startY) * d.scale;
    const s = d.start;
    const MIN = 8;
    let r: Rect;
    if (d.handle === "move") {
      r = { ...s, x: clamp(s.x + dx, 0, nat.width - s.w), y: clamp(s.y + dy, 0, nat.height - s.h) };
    } else {
      const left = d.handle.includes("w");
      const top = d.handle.includes("n");
      let x1 = left ? clamp(s.x + dx, 0, s.x + s.w - MIN) : s.x;
      let y1 = top ? clamp(s.y + dy, 0, s.y + s.h - MIN) : s.y;
      let x2 = left ? s.x + s.w : clamp(s.x + s.w + dx, s.x + MIN, nat.width);
      let y2 = top ? s.y + s.h : clamp(s.y + s.h + dy, s.y + MIN, nat.height);
      if (ratio) {
        let w = x2 - x1;
        let h = w / ratio;
        const maxH = top ? y2 : nat.height - y1;
        if (h > maxH) {
          h = maxH;
          w = h * ratio;
        }
        if (left) x1 = x2 - w;
        else x2 = x1 + w;
        if (top) y1 = y2 - h;
        else y2 = y1 + h;
      }
      r = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
    }
    setRect(r);
    setOutput(null);
  };

  const setField = (k: keyof Rect, v: number) => {
    if (!rect || !nat || !Number.isFinite(v)) return;
    const r = { ...rect, [k]: Math.max(0, v) };
    r.w = clamp(r.w, 1, nat.width);
    r.h = clamp(r.h, 1, nat.height);
    r.x = clamp(r.x, 0, nat.width - r.w);
    r.y = clamp(r.y, 0, nat.height - r.h);
    setRect(r);
    setRatio(0);
    setOutput(null);
  };

  const crop = async () => {
    if (!file || !rect) return;
    setBusy(true);
    setError(null);
    markUsed(slug);
    try {
      const crop = { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.w), height: Math.round(rect.h) };
      const { blob } = await transformImage(file, { format, quality: 0.92, crop });
      setOutput({ name: `${baseName(file.name)}-cropped.${EXT[format]}`, blob, sourceIndex: 0, note: `${crop.width}×${crop.height}px` });
      toast("success", "Cropped", "Your image is ready.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!file)
    return (
      <div className="space-y-4">
        {error && (
          <p role="alert" className="flex items-center gap-2 text-sm text-danger">
            <AlertCircle className="size-4" aria-hidden="true" /> {error}
          </p>
        )}
        <Dropzone accept={KIND_GROUPS.image} acceptAttr="image/*,.heic,.heif" acceptLabel="One image — JPG, PNG, WebP, HEIC" multiple={false} maxSizeMB={100} maxFiles={1} existing={0} onFiles={(f) => { setError(null); setFile(f[0]); }} />
      </div>
    );

  const pct = (v: number, total: number) => `${(v / total) * 100}%`;
  const num = "h-9 w-full rounded-lg border border-line bg-surface px-2.5 text-sm text-ink outline-none focus:border-line-strong tabular-nums";

  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="checker flex min-h-64 items-center justify-center rounded-3xl border border-line p-4">
          {src && nat && rect ? (
            <div className="relative inline-block max-w-full touch-none select-none" onPointerMove={onPointerMove} onPointerUp={() => (drag.current = null)} onPointerCancel={() => (drag.current = null)}>
              {/* eslint-disable-next-line @next/next/no-img-element -- local blob preview */}
              <img ref={imgRef} src={src} alt="Image to crop" className="block max-h-[65dvh] max-w-full" draggable={false} />
              <div
                className="absolute cursor-move border-2 border-white shadow-[0_0_0_9999px_rgba(0,0,0,0.55)]"
                style={{ left: pct(rect.x, nat.width), top: pct(rect.y, nat.height), width: pct(rect.w, nat.width), height: pct(rect.h, nat.height) }}
                data-handle="move"
                onPointerDown={onPointerDown}
                role="group"
                aria-label="Crop area. Use the number fields for precise keyboard control."
              >
                <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3" aria-hidden="true">
                  {Array.from({ length: 9 }, (_, i) => (
                    <span key={i} className="border border-white/25" />
                  ))}
                </div>
                {(["nw", "ne", "sw", "se"] as const).map((h) => (
                  <span
                    key={h}
                    data-handle={h}
                    onPointerDown={onPointerDown}
                    className={cn(
                      "absolute size-4 rounded-full border-2 border-white bg-brand shadow",
                      h === "nw" && "-left-2 -top-2 cursor-nwse-resize",
                      h === "ne" && "-right-2 -top-2 cursor-nesw-resize",
                      h === "sw" && "-bottom-2 -left-2 cursor-nesw-resize",
                      h === "se" && "-bottom-2 -right-2 cursor-nwse-resize",
                    )}
                    aria-hidden="true"
                  />
                ))}
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted">Loading image…</p>
          )}
        </div>

        <aside className="h-fit space-y-5 rounded-3xl border border-line bg-surface p-5 shadow-soft">
          <div>
            <p className="mb-2 text-[13px] font-medium text-ink-2">Aspect ratio</p>
            <div className="grid grid-cols-3 gap-1.5">
              {RATIOS.map((r) => (
                <button
                  key={r.label}
                  type="button"
                  onClick={() => setAspect(r.value)}
                  aria-pressed={ratio === r.value}
                  className={cn("rounded-lg border px-2 py-1.5 text-[13px] font-medium", ratio === r.value ? "border-ink bg-ink text-bg" : "border-line text-ink-2 hover:border-line-strong")}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>
          {rect && (
            <div className="grid grid-cols-2 gap-3">
              {(["x", "y", "w", "h"] as const).map((k) => (
                <label key={k} className="text-[12.5px] font-medium text-ink-2">
                  {k === "w" ? "Width" : k === "h" ? "Height" : k.toUpperCase()} (px)
                  <input type="number" className={cn(num, "mt-1")} value={Math.round(rect[k])} min={k === "w" || k === "h" ? 1 : 0} onChange={(e) => setField(k, Number(e.target.value))} />
                </label>
              ))}
            </div>
          )}
          <div>
            <p className="mb-2 text-[13px] font-medium text-ink-2">Format</p>
            <div className="flex gap-1 rounded-xl border border-line bg-surface-2 p-1">
              {(["jpeg", "png", "webp"] as const).map((f) => (
                <button key={f} type="button" onClick={() => setFormat(f)} aria-pressed={format === f} className={cn("flex-1 rounded-lg py-1.5 text-[13px] font-medium", format === f ? "bg-surface text-ink shadow-soft" : "text-muted")}>
                  {f === "jpeg" ? "JPG" : f.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          <Button variant="brand" size="lg" className="w-full" onClick={crop} loading={busy} disabled={!rect}>
            <CropIcon className="size-4" aria-hidden="true" /> Crop image
          </Button>
          <Button variant="ghost" size="sm" className="w-full" onClick={() => { setFile(null); setSrc(null); setOutput(null); setRect(null); }}>
            <RefreshCcw className="size-3.5" aria-hidden="true" /> Choose another image
          </Button>
        </aside>
      </div>
      {output && <Results outputs={[output]} inputs={[file]} compare={false} zipName="crop.zip" />}
    </div>
  );
}
