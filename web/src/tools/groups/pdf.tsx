"use client";
import { BatchTool } from "../framework/batch-tool";
import type { BatchConfig } from "../framework/types";
import { pdfOp, fontIfNeeded, ToolError } from "@/lib/pdf/client";
import { baseName, KIND_GROUPS } from "@/lib/files";
import { imagesToPdfConfig, pdfToImagesConfig, outName } from "../factories";
import { parsePageRanges } from "@/lib/pages";
import { readBuf, pdfOutput, rasterCompress, checkAbort } from "../shared";
import { PageTool } from "../pdf/page-tool";
import { MetadataTool } from "../pdf/metadata-tool";

const PDF = { accept: KIND_GROUPS.pdf, acceptAttr: "application/pdf,.pdf", acceptLabel: "PDF files", preview: "pdf" as const };
const IMG_ACCEPT = "image/*,.heic,.heif";

const configs: Record<string, BatchConfig> = {
  "merge-pdf": {
    ...PDF,
    multiple: true,
    minFiles: 2,
    maxFiles: 100,
    maxSizeMB: 200,
    sortable: true,
    cta: "Merge PDFs",
    fields: [{ key: "filename", label: "Output file name", type: "text", default: "merged", placeholder: "merged", maxLength: 120 }],
    combine: async (files, o, ctx) => {
      ctx.progress(null, `Reading ${files.length} files…`);
      const bufs = [];
      for (const f of files) bufs.push(await readBuf(f));
      checkAbort(ctx.signal);
      ctx.progress(null, "Merging…");
      const bytes = await pdfOp("merge", bufs);
      return [pdfOutput(bytes, outName(o, "merged"))];
    },
  },

  "split-pdf": {
    ...PDF,
    multiple: false,
    maxSizeMB: 300,
    cta: "Split PDF",
    fields: [
      { key: "mode", label: "Split mode", type: "segmented", default: "ranges", options: [{ value: "ranges", label: "By ranges" }, { value: "every", label: "Every N pages" }, { value: "each", label: "Every page" }] },
      { key: "ranges", label: "Ranges", type: "text", default: "1-2, 3-", placeholder: "e.g. 1-3, 4-6, 7-", help: "Each range becomes its own PDF.", showIf: (o) => o.mode === "ranges" },
      { key: "size", label: "Pages per file", type: "number", min: 1, max: 1000, default: 2, showIf: (o) => o.mode === "every" },
    ],
    validate: (o) => (o.mode === "every" && (!Number.isInteger(o.size) || Number(o.size) < 1) ? "Pages per file must be a whole number of at least 1." : null),
    each: async (file, o, ctx) => {
      const buf = await readBuf(file);
      const { pageCount } = await pdfOp("getInfo", buf.slice(0));
      const mode =
        o.mode === "ranges"
          ? { kind: "ranges" as const, ranges: parsePageRanges(String(o.ranges), pageCount) }
          : o.mode === "every"
            ? { kind: "every" as const, size: Number(o.size) }
            : { kind: "each" as const };
      ctx.progress(null, "Splitting…");
      const parts = await pdfOp("split", buf, mode);
      return parts.map((p) => pdfOutput(p.bytes, `${baseName(file.name)}-${p.label}.pdf`));
    },
  },

  "compress-pdf": {
    ...PDF,
    multiple: true,
    maxFiles: 20,
    maxSizeMB: 300,
    cta: "Compress PDF",
    compare: false,
    fields: [
      { key: "mode", label: "Compression", type: "segmented", default: "lossless", options: [{ value: "lossless", label: "Lossless" }, { value: "strong", label: "Strong" }] },
      {
        key: "level",
        label: "Quality",
        type: "segmented",
        default: "balanced",
        options: [{ value: "high", label: "High" }, { value: "balanced", label: "Balanced" }, { value: "small", label: "Smallest" }],
        showIf: (o) => o.mode === "strong",
        help: "Strong mode turns pages into images, so text is no longer selectable.",
      },
    ],
    each: async (file, o, ctx) => {
      let bytes: Uint8Array;
      if (o.mode === "strong") {
        const preset = { high: [150, 0.8], balanced: [110, 0.65], small: [80, 0.5] }[String(o.level) as "high" | "balanced" | "small"];
        bytes = await rasterCompress(file, preset[0], preset[1], ctx);
      } else {
        ctx.progress(null, "Optimising structure…");
        bytes = await pdfOp("optimise", await readBuf(file));
      }
      const name = `${baseName(file.name)}-compressed.pdf`;
      if (bytes.byteLength >= file.size) return [{ name: file.name, blob: file, note: "Already optimised, original kept" }];
      return [pdfOutput(bytes, name)];
    },
  },

  "add-page-numbers": {
    ...PDF,
    multiple: true,
    maxFiles: 20,
    maxSizeMB: 300,
    cta: "Add page numbers",
    fields: [
      {
        key: "position",
        label: "Position",
        type: "select",
        default: "bottom-center",
        options: [
          { value: "bottom-center", label: "Bottom centre" },
          { value: "bottom-right", label: "Bottom right" },
          { value: "bottom-left", label: "Bottom left" },
          { value: "top-center", label: "Top centre" },
          { value: "top-right", label: "Top right" },
          { value: "top-left", label: "Top left" },
        ],
        half: true,
      },
      {
        key: "format",
        label: "Format",
        type: "select",
        default: "n",
        options: [
          { value: "n", label: "1" },
          { value: "n-of-total", label: "1 / 10" },
          { value: "page-n", label: "Page 1" },
          { value: "page-n-of-total", label: "Page 1 of 10" },
        ],
        half: true,
      },
      { key: "startAt", label: "Start at", type: "number", min: 0, max: 100000, default: 1, half: true },
      { key: "fontSize", label: "Font size", type: "number", min: 6, max: 72, default: 11, unit: "pt", half: true },
      { key: "margin", label: "Margin", type: "number", min: 4, max: 200, default: 28, unit: "pt", half: true },
      { key: "color", label: "Colour", type: "color", default: "#333333", half: true },
      { key: "pages", label: "Only these pages (optional)", type: "text", default: "", placeholder: "All pages, or e.g. 2-", maxLength: 200 },
    ],
    validate: (o) => (!Number.isFinite(o.fontSize) || !Number.isFinite(o.startAt) || !Number.isFinite(o.margin) ? "Fill in all number fields." : null),
    each: async (file, o, ctx) => {
      ctx.progress(null, "Stamping numbers…");
      const buf = await readBuf(file);
      let indices: number[] | undefined;
      if (String(o.pages).trim()) {
        const { pageCount } = await pdfOp("getInfo", buf.slice(0));
        indices = parsePageRanges(String(o.pages), pageCount).flatMap((r) => Array.from({ length: r.end - r.start + 1 }, (_, k) => r.start - 1 + k));
        indices = [...new Set(indices)].sort((a, b) => a - b);
      }
      const bytes = await pdfOp(
        "addPageNumbers",
        buf,
        {
          position: o.position as never,
          format: o.format as never,
          startAt: Number(o.startAt),
          fontSize: Number(o.fontSize),
          margin: Number(o.margin),
          color: String(o.color),
          indices,
        },
        undefined,
      );
      return [pdfOutput(bytes, `${baseName(file.name)}-numbered.pdf`)];
    },
  },

  "watermark-pdf": {
    ...PDF,
    multiple: true,
    maxFiles: 20,
    maxSizeMB: 300,
    cta: "Add watermark",
    fields: [
      { key: "text", label: "Watermark text", type: "text", default: "CONFIDENTIAL", maxLength: 200 },
      { key: "layout", label: "Layout", type: "segmented", default: "center", options: [{ value: "center", label: "Centred" }, { value: "tile", label: "Tiled" }] },
      { key: "fontSize", label: "Size", type: "range", min: 12, max: 120, default: 56, format: (v) => `${v} pt` },
      { key: "opacity", label: "Opacity", type: "range", min: 5, max: 100, default: 20, format: (v) => `${v}%` },
      { key: "angle", label: "Angle", type: "range", min: -90, max: 90, default: 45, format: (v) => `${v}°` },
      { key: "color", label: "Colour", type: "color", default: "#e8492a" },
    ],
    validate: (o) => (!String(o.text).trim() ? "Enter watermark text." : null),
    each: async (file, o, ctx) => {
      ctx.progress(null, "Applying watermark…");
      const text = String(o.text);
      const bytes = await pdfOp(
        "watermark",
        await readBuf(file),
        { text, fontSize: Number(o.fontSize), opacity: Number(o.opacity) / 100, angle: Number(o.angle), color: String(o.color), layout: o.layout as "center" | "tile" },
        await fontIfNeeded(text),
      );
      return [pdfOutput(bytes, `${baseName(file.name)}-watermarked.pdf`)];
    },
  },

  "protect-pdf": {
    ...PDF,
    multiple: true,
    maxFiles: 20,
    maxSizeMB: 300,
    cta: "Protect PDF",
    fields: [
      { key: "password", label: "Password", type: "password", default: "", maxLength: 127 },
      { key: "confirm", label: "Confirm password", type: "password", default: "", maxLength: 127 },
      { key: "allowPrinting", label: "Allow printing", type: "checkbox", default: true },
      { key: "allowCopying", label: "Allow copying text and images", type: "checkbox", default: false },
      { key: "allowModifying", label: "Allow editing, comments and form filling", type: "checkbox", default: false },
    ],
    validate: (o) => {
      const p = String(o.password);
      if (p.length < 4) return "Use a password with at least 4 characters (12+ recommended).";
      if (p !== String(o.confirm)) return "The passwords don't match.";
      return null;
    },
    each: async (file, o, ctx) => {
      ctx.progress(null, "Encrypting with AES-256…");
      const bytes = await pdfOp("protect", await readBuf(file), {
        userPassword: String(o.password),
        allowPrinting: Boolean(o.allowPrinting),
        allowCopying: Boolean(o.allowCopying),
        allowModifying: Boolean(o.allowModifying),
      });
      return [pdfOutput(bytes, `${baseName(file.name)}-protected.pdf`)];
    },
  },

  "unlock-pdf": {
    ...PDF,
    multiple: true,
    maxFiles: 20,
    maxSizeMB: 300,
    cta: "Unlock PDF",
    fields: [{ key: "password", label: "Current password", type: "password", default: "", maxLength: 127, autoComplete: "current-password", help: "The same password is tried for every file." }],
    each: async (file, o, ctx) => {
      ctx.progress(null, "Decrypting…");
      const bytes = await pdfOp("unlock", await readBuf(file), String(o.password));
      return [pdfOutput(bytes, `${baseName(file.name)}-unlocked.pdf`)];
    },
  },

  "images-to-pdf": imagesToPdfConfig(KIND_GROUPS.image, "JPG, PNG, WebP, GIF, BMP, HEIC", IMG_ACCEPT),
  "pdf-to-images": pdfToImagesConfig("choose"),
};

export default function PdfGroup({ slug }: { slug: string }) {
  if (slug === "organize-pdf") return <PageTool slug={slug} mode="organize" />;
  if (slug === "extract-pages") return <PageTool slug={slug} mode="extract" />;
  if (slug === "delete-pages") return <PageTool slug={slug} mode="delete" />;
  if (slug === "rotate-pdf") return <PageTool slug={slug} mode="rotate" />;
  if (slug === "edit-pdf-metadata") return <MetadataTool slug={slug} />;
  const config = configs[slug];
  if (!config) throw new ToolError(`Unknown tool ${slug}`);
  return <BatchTool slug={slug} config={config} />;
}

