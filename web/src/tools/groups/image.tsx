"use client";
import { BatchTool } from "../framework/batch-tool";
import type { BatchConfig, Opts } from "../framework/types";
import { transformImage, compressImage, imageSize, EXT, type OutputFormat } from "@/lib/image/ops";
import { baseName, KIND_GROUPS, sniffFile } from "@/lib/files";
import { ToolError } from "@/lib/pdf/client";
import { CropTool } from "../image/crop-tool";

const ALL = { accept: KIND_GROUPS.image, acceptAttr: "image/*,.heic,.heif", acceptLabel: "JPG, PNG, WebP, GIF, BMP, HEIC" };

const quality = (def = 90, label = "Quality") => ({ key: "quality", label, type: "range" as const, min: 30, max: 100, default: def, format: (v: number) => `${v}%` });

function convertTo(format: OutputFormat | "choose", accept: BatchConfig["accept"], acceptAttr: string, acceptLabel: string, extra: BatchConfig["fields"] = []): BatchConfig {
  const fmt = (o: Opts) => (format === "choose" ? (o.format as OutputFormat) : format);
  return {
    accept,
    acceptAttr,
    acceptLabel,
    preview: "image",
    multiple: true,
    maxFiles: 100,
    maxSizeMB: 100,
    compare: true,
    cta: format === "choose" ? "Convert" : `Convert to ${format === "jpeg" ? "JPG" : format.toUpperCase()}`,
    fields: [
      ...(format === "choose"
        ? [{ key: "format", label: "Convert to", type: "segmented" as const, default: "jpeg", options: [{ value: "jpeg", label: "JPG" }, { value: "png", label: "PNG" }, { value: "webp", label: "WebP" }] }]
        : []),
      { ...quality(format === "webp" ? 82 : 92), showIf: (o: Opts) => fmt(o) !== "png" },
      { key: "background", label: "Background for transparent areas", type: "color", default: "#ffffff", showIf: (o: Opts) => fmt(o) === "jpeg" },
      ...extra,
    ],
    each: async (file, o, ctx) => {
      ctx.progress(null, "Converting…");
      const f = fmt(o);
      const { blob } = await transformImage(file, { format: f, quality: Number(o.quality ?? 92) / 100, background: String(o.background ?? "#ffffff") });
      return [{ name: `${baseName(file.name)}.${EXT[f]}`, blob }];
    },
  };
}

const configs: Record<string, BatchConfig> = {
  "jpg-to-png": convertTo("png", KIND_GROUPS.jpeg, "image/jpeg,.jpg,.jpeg", "JPG / JPEG images"),
  "png-to-jpg": convertTo("jpeg", KIND_GROUPS.png, "image/png,.png", "PNG images"),
  "convert-to-webp": convertTo("webp", KIND_GROUPS.image, ALL.acceptAttr, ALL.acceptLabel),
  "webp-to-jpg": {
    ...convertTo("choose", ["webp"], "image/webp,.webp", "WebP images"),
    fields: [
      { key: "format", label: "Convert to", type: "segmented", default: "jpeg", options: [{ value: "jpeg", label: "JPG" }, { value: "png", label: "PNG" }] },
      { ...quality(92), showIf: (o) => o.format === "jpeg" },
      { key: "background", label: "Background for transparent areas", type: "color", default: "#ffffff", showIf: (o) => o.format === "jpeg" },
    ],
  },
  "heic-to-jpg": {
    ...convertTo("choose", KIND_GROUPS.heic, ".heic,.heif,image/heic,image/heif", "HEIC / HEIF photos"),
    fields: [
      { key: "format", label: "Convert to", type: "segmented", default: "jpeg", options: [{ value: "jpeg", label: "JPG" }, { value: "png", label: "PNG" }] },
      { ...quality(92), showIf: (o) => o.format === "jpeg" },
    ],
    compare: false,
  },

  "compress-image": {
    accept: ["jpeg", "png", "webp"],
    acceptAttr: "image/jpeg,image/png,image/webp",
    acceptLabel: "JPG, PNG, WebP",
    preview: "image",
    multiple: true,
    maxFiles: 100,
    maxSizeMB: 100,
    compare: true,
    cta: "Compress images",
    fields: [
      { ...quality(75), help: "75% is a good balance. Lower values shrink files further but show artefacts." },
      { key: "maxWidth", label: "Max width (optional)", type: "number", min: 0, max: 16000, default: 0, unit: "px", help: "0 keeps the original size. Downscaling saves the most space." },
    ],
    each: async (file, o, ctx) => {
      ctx.progress(null, "Compressing…");
      const { blob, kept, format } = await compressImage(file, Number(o.quality) / 100, Number(o.maxWidth) > 0 ? Number(o.maxWidth) : undefined);
      if (kept) return [{ name: file.name, blob, note: "Already optimised, original kept" }];
      const origKind = await sniffFile(file);
      const note = origKind === "png" && format === "webp" ? "Converted to WebP for lossy compression" : undefined;
      return [{ name: `${baseName(file.name)}.${EXT[format]}`, blob, note }];
    },
  },

  "resize-image": {
    ...ALL,
    preview: "image",
    multiple: true,
    maxFiles: 100,
    maxSizeMB: 100,
    compare: true,
    cta: "Resize images",
    fields: [
      { key: "by", label: "Resize by", type: "segmented", default: "percent", options: [{ value: "percent", label: "Percentage" }, { value: "pixels", label: "Pixels" }] },
      { key: "percent", label: "Scale", type: "range", min: 5, max: 200, default: 50, format: (v) => `${v}%`, showIf: (o) => o.by === "percent" },
      { key: "width", label: "Width", type: "number", min: 0, max: 16000, default: 1280, unit: "px", half: true, showIf: (o) => o.by === "pixels" },
      { key: "height", label: "Height", type: "number", min: 0, max: 16000, default: 0, unit: "px", half: true, showIf: (o) => o.by === "pixels", help: "0 = keep aspect ratio" },
      { key: "fit", label: "When both are set", type: "segmented", default: "contain", options: [{ value: "contain", label: "Fit inside" }, { value: "stretch", label: "Stretch" }], showIf: (o) => o.by === "pixels" && Number(o.width) > 0 && Number(o.height) > 0 },
      { key: "format", label: "Output format", type: "segmented", default: "same", options: [{ value: "same", label: "Same" }, { value: "jpeg", label: "JPG" }, { value: "png", label: "PNG" }, { value: "webp", label: "WebP" }] },
      { ...quality(90), showIf: (o) => o.format !== "png" },
    ],
    validate: (o) => (o.by === "pixels" && !(Number(o.width) > 0) && !(Number(o.height) > 0) ? "Enter a width, a height, or both." : null),
    each: async (file, o, ctx) => {
      ctx.progress(null, "Resizing…");
      const { width: w0, height: h0 } = await imageSize(file);
      let w: number, h: number;
      if (o.by === "percent") {
        w = (w0 * Number(o.percent)) / 100;
        h = (h0 * Number(o.percent)) / 100;
      } else {
        const tw = Number(o.width) || 0;
        const th = Number(o.height) || 0;
        if (tw && th) {
          if (o.fit === "stretch") [w, h] = [tw, th];
          else {
            const s = Math.min(tw / w0, th / h0);
            [w, h] = [w0 * s, h0 * s];
          }
        } else if (tw) [w, h] = [tw, (h0 * tw) / w0];
        else [w, h] = [(w0 * th) / h0, th];
      }
      const format = await outFormat(file, String(o.format));
      const { blob, width, height } = await transformImage(file, { format, quality: Number(o.quality) / 100, width: w, height: h });
      return [{ name: `${baseName(file.name)}-${width}x${height}.${EXT[format]}`, blob, note: `${w0}×${h0} → ${width}×${height}` }];
    },
  },

  "rotate-image": {
    ...ALL,
    preview: "image",
    multiple: true,
    maxFiles: 100,
    maxSizeMB: 100,
    compare: true,
    cta: "Rotate images",
    fields: [
      { key: "rotate", label: "Rotate", type: "segmented", default: "90", options: [{ value: "0", label: "0°" }, { value: "90", label: "90° →" }, { value: "180", label: "180°" }, { value: "270", label: "← 90°" }] },
      { key: "flipH", label: "Flip horizontally (mirror)", type: "checkbox", default: false },
      { key: "flipV", label: "Flip vertically", type: "checkbox", default: false },
    ],
    validate: (o) => (o.rotate === "0" && !o.flipH && !o.flipV ? "Choose a rotation or a flip." : null),
    each: async (file, o, ctx) => {
      ctx.progress(null, "Rotating…");
      const format = await outFormat(file, "same");
      const { blob } = await transformImage(file, { format, quality: 0.92, rotate: Number(o.rotate) as 0 | 90 | 180 | 270, flipH: Boolean(o.flipH), flipV: Boolean(o.flipV) });
      return [{ name: `${baseName(file.name)}-rotated.${EXT[format]}`, blob }];
    },
  },
};

async function outFormat(file: File, choice: string): Promise<OutputFormat> {
  if (choice === "jpeg" || choice === "png" || choice === "webp") return choice;
  const k = await sniffFile(file);
  return k === "png" || k === "gif" || k === "bmp" ? "png" : k === "webp" ? "webp" : "jpeg";
}

export default function ImageGroup({ slug }: { slug: string }) {
  if (slug === "crop-image") return <CropTool slug={slug} />;
  const config = configs[slug];
  if (!config) throw new ToolError(`Unknown tool ${slug}`);
  return <BatchTool slug={slug} config={config} />;
}
