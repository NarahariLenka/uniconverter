"use client";
import { BatchTool } from "../framework/batch-tool";
import type { BatchConfig, Opts } from "../framework/types";
import { ToolError } from "@/lib/pdf/client";
import { terminateFFmpeg, probeDuration } from "@/lib/media/ffmpeg";
import { Callout } from "@/components/ui/misc";
import { Info } from "@/components/icons";
import { AUDIO_CODEC, ffJob } from "../media/common";
import { TrimTool } from "../media/trim-tool";
import { MediaSource } from "../media/media-source";

const VIDEO = { accept: ["mp4", "webm", "avi", "ogg"] as BatchConfig["accept"], acceptAttr: "video/*,.mkv,.mov,.avi", acceptLabel: "MP4, MOV, WebM, MKV, AVI" };
const AUDIO = { accept: ["mp3", "wav", "ogg", "flac", "aac", "mp4", "webm"] as BatchConfig["accept"], acceptAttr: "audio/*,.m4a,.aac,.flac,.ogg,.opus,.wav,.mp3,.weba", acceptLabel: "MP3, WAV, AAC, M4A, OGG, FLAC" };
const MAX = 700;

const engineNote = (
  <Callout tone="neutral" icon={<Info className="size-4 text-muted" />}>
    Runs on your device with FFmpeg (WebAssembly). The engine (~31 MB) downloads once on first use. Keep this tab open while it works.
  </Callout>
);

const bitrate = { key: "bitrate", label: "Bitrate", type: "segmented" as const, default: "192", options: [{ value: "128", label: "128k" }, { value: "192", label: "192k" }, { value: "256", label: "256k" }, { value: "320", label: "320k" }] };

function audioArgs(fmt: string, o: Opts): string[] {
  const codec = AUDIO_CODEC[fmt];
  if (!codec) throw new ToolError("Unsupported output format.");
  const lossy = fmt === "mp3" || fmt === "m4a" || fmt === "aac" || fmt === "ogg";
  return ["-vn", ...codec, ...(lossy ? (fmt === "ogg" ? ["-q:a", String(Math.round(Number(o.bitrate) / 40))] : ["-b:a", `${o.bitrate}k`]) : [])];
}

const configs: Record<string, BatchConfig> = {
  "mp4-to-mp3": {
    ...VIDEO,
    preview: "media",
    multiple: true,
    maxFiles: 10,
    maxSizeMB: MAX,
    cta: "Convert to MP3",
    notice: engineNote,
    fields: [bitrate],
    onCancel: terminateFFmpeg,
    each: async (file, o, ctx) => [await ffJob(file, ctx, { ext: "mp3", args: audioArgs("mp3", o) })],
  },

  "audio-converter": {
    ...AUDIO,
    preview: "media",
    multiple: true,
    maxFiles: 20,
    maxSizeMB: MAX,
    cta: "Convert audio",
    notice: engineNote,
    fields: [
      {
        key: "format",
        label: "Convert to",
        type: "select",
        default: "mp3",
        options: [
          { value: "mp3", label: "MP3" },
          { value: "wav", label: "WAV (uncompressed)" },
          { value: "m4a", label: "AAC in M4A (Apple-friendly)" },
          { value: "aac", label: "AAC (raw .aac)" },
          { value: "ogg", label: "OGG Vorbis" },
          { value: "flac", label: "FLAC (lossless)" },
        ],
      },
      { ...bitrate, showIf: (o) => ["mp3", "m4a", "aac", "ogg"].includes(String(o.format)) },
    ],
    onCancel: terminateFFmpeg,
    each: async (file, o, ctx) => [await ffJob(file, ctx, { ext: String(o.format), args: audioArgs(String(o.format), o) })],
  },

  "extract-audio": {
    ...VIDEO,
    preview: "media",
    multiple: true,
    maxFiles: 10,
    maxSizeMB: MAX,
    cta: "Extract audio",
    notice: engineNote,
    fields: [
      { key: "mode", label: "Output", type: "segmented", default: "copy", options: [{ value: "copy", label: "Original (lossless)" }, { value: "mp3", label: "MP3" }, { value: "wav", label: "WAV" }] },
      { ...bitrate, showIf: (o) => o.mode === "mp3" },
    ],
    onCancel: terminateFFmpeg,
    each: async (file, o, ctx) => {
      if (o.mode !== "copy") return [await ffJob(file, ctx, { ext: String(o.mode), args: audioArgs(String(o.mode), o) })];
      // Stream copy: M4A fits AAC/ALAC/MP3; fall back to Matroska audio for anything else (e.g. Opus, Vorbis).
      try {
        return [await ffJob(file, ctx, { ext: "m4a", args: ["-vn", "-c:a", "copy"] })];
      } catch (e) {
        if (ctx.signal.aborted) throw e;
        return [{ ...(await ffJob(file, ctx, { ext: "mka", args: ["-vn", "-c:a", "copy"] })), note: "Saved as .mka to keep the original codec" }];
      }
    },
  },

  "compress-video": {
    ...VIDEO,
    preview: "media",
    multiple: false,
    maxSizeMB: MAX,
    cta: "Compress video",
    notice: engineNote,
    fields: [
      { key: "quality", label: "Quality", type: "segmented", default: "28", options: [{ value: "23", label: "High" }, { value: "28", label: "Balanced" }, { value: "33", label: "Smallest" }] },
      { key: "height", label: "Max resolution", type: "segmented", default: "720", options: [{ value: "0", label: "Original" }, { value: "1080", label: "1080p" }, { value: "720", label: "720p" }, { value: "480", label: "480p" }] },
      { key: "mute", label: "Remove audio", type: "checkbox", default: false },
    ],
    onCancel: terminateFFmpeg,
    each: async (file, o, ctx) => {
      const h = Number(o.height);
      const out = await ffJob(file, ctx, {
        ext: "mp4",
        suffix: "-compressed",
        args: [
          ...(h ? ["-vf", `scale=-2:'min(${h},ih)'`] : []),
          "-c:v", "libx264", "-preset", "veryfast", "-crf", String(o.quality), "-pix_fmt", "yuv420p",
          ...(o.mute ? ["-an"] : ["-c:a", "aac", "-b:a", "128k"]),
          "-movflags", "+faststart",
        ],
      });
      if (out.blob.size >= file.size) return [{ name: file.name, blob: file, note: "Compression would not reduce the size, original kept" }];
      return [out];
    },
  },

  "video-converter": {
    ...VIDEO,
    preview: "media",
    multiple: true,
    maxFiles: 5,
    maxSizeMB: MAX,
    cta: "Convert video",
    notice: engineNote,
    fields: [
      { key: "format", label: "Convert to", type: "segmented", default: "mp4", options: [{ value: "mp4", label: "MP4" }, { value: "webm", label: "WebM" }, { value: "mov", label: "MOV" }, { value: "mkv", label: "MKV" }] },
      { key: "fast", label: "Try fast remux first (no quality loss when codecs are compatible)", type: "checkbox", default: true, showIf: (o) => o.format !== "webm" },
    ],
    onCancel: terminateFFmpeg,
    each: async (file, o, ctx) => {
      const fmt = String(o.format);
      if (fmt !== "webm" && o.fast) {
        try {
          const out = await ffJob(file, ctx, { ext: fmt, args: ["-c", "copy", ...(fmt === "mp4" || fmt === "mov" ? ["-movflags", "+faststart"] : [])] });
          return [{ ...out, note: "Remuxed without re-encoding" }];
        } catch (e) {
          if (ctx.signal.aborted) throw e;
          ctx.progress(null, "Codecs not compatible, re-encoding…");
        }
      }
      const args =
        fmt === "webm"
          ? ["-c:v", "libvpx", "-b:v", "1M", "-crf", "10", "-deadline", "realtime", "-cpu-used", "8", "-c:a", "libvorbis", "-q:a", "4"]
          : ["-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", ...(fmt === "mkv" ? [] : ["-movflags", "+faststart"])];
      return [await ffJob(file, ctx, { ext: fmt, args })];
    },
  },

  "video-to-gif": {
    ...VIDEO,
    preview: "media",
    multiple: false,
    maxSizeMB: MAX,
    cta: "Create GIF",
    notice: engineNote,
    fields: [
      { key: "start", label: "Start at", type: "number", min: 0, max: 86400, step: 0.1, default: 0, unit: "sec", half: true },
      { key: "duration", label: "Length", type: "number", min: 0.5, max: 30, step: 0.5, default: 5, unit: "sec", half: true },
      { key: "fps", label: "Frame rate", type: "segmented", default: "12", options: [{ value: "8", label: "8 fps" }, { value: "12", label: "12 fps" }, { value: "15", label: "15 fps" }, { value: "24", label: "24 fps" }] },
      { key: "width", label: "Width", type: "segmented", default: "480", options: [{ value: "320", label: "320px" }, { value: "480", label: "480px" }, { value: "640", label: "640px" }, { value: "800", label: "800px" }] },
    ],
    validate: (o) => (!(Number(o.duration) > 0) || Number(o.duration) > 30 ? "Length must be between 0.5 and 30 seconds." : !(Number(o.start) >= 0) ? "Start must be 0 or more." : null),
    onCancel: terminateFFmpeg,
    each: async (file, o, ctx) => {
      const total = await probeDuration(file);
      const start = Number(o.start);
      if (Number.isFinite(total) && start >= total) throw new ToolError(`The video is only ${total.toFixed(1)} s long.`, "bad-input");
      const dur = Number.isFinite(total) ? Math.min(Number(o.duration), total - start) : Number(o.duration);
      return [
        await ffJob(file, ctx, {
          ext: "gif",
          durationHint: dur,
          preInputArgs: ["-ss", start.toFixed(2)],
          args: ["-t", dur.toFixed(2), "-vf", `fps=${Number(o.fps)},scale=${Number(o.width)}:-1:flags=lanczos,split[s0][s1];[s0]palettegen=stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=4`, "-loop", "0"],
        }),
      ];
    },
  },
};

export default function MediaGroup({ slug }: { slug: string }) {
  if (slug === "trim-video") return <TrimTool slug={slug} kind="video" />;
  if (slug === "trim-audio") return <TrimTool slug={slug} kind="audio" />;
  const config = configs[slug];
  if (!config) throw new ToolError(`Unknown tool ${slug}`);
  return <BatchTool slug={slug} config={config} Input={MediaSource} />;
}
