"use client";
/** Config factories shared by the PDF and Documents groups. */
import type { BatchConfig, Opts } from "./framework/types";
import { pdfOp } from "@/lib/pdf/client";
import { sanitizeFilename } from "@/lib/files";
import { toEmbeddable } from "@/lib/image/ops";
import { pdfOutput, pdfToImages, checkAbort } from "./shared";

const PDF = { accept: ["pdf"] as BatchConfig["accept"], acceptAttr: "application/pdf,.pdf", acceptLabel: "PDF files", preview: "pdf" as const };

export const outName = (o: Opts, fallback: string) => {
  const raw = String(o.filename ?? "").trim();
  return `${sanitizeFilename(raw.replace(/\.pdf$/i, ""), fallback)}.pdf`;
};

export const imagesToPdfConfig = (accept: BatchConfig["accept"], label: string, acceptAttr: string): BatchConfig => ({
  accept,
  acceptAttr,
  acceptLabel: label,
  preview: "image",
  multiple: true,
  maxFiles: 200,
  maxSizeMB: 50,
  sortable: true,
  cta: "Create PDF",
  fields: [
    { key: "pageSize", label: "Page size", type: "segmented", default: "a4", options: [{ value: "fit", label: "Fit image" }, { value: "a4", label: "A4" }, { value: "letter", label: "Letter" }] },
    { key: "orientation", label: "Orientation", type: "segmented", default: "auto", options: [{ value: "auto", label: "Auto" }, { value: "portrait", label: "Portrait" }, { value: "landscape", label: "Landscape" }], showIf: (o) => o.pageSize !== "fit" },
    { key: "margin", label: "Margin", type: "segmented", default: "20", options: [{ value: "0", label: "None" }, { value: "20", label: "Small" }, { value: "48", label: "Large" }] },
    { key: "filename", label: "Output file name", type: "text", default: "images", placeholder: "images", maxLength: 120 },
  ],
  combine: async (files, o, ctx) => {
    const images = [];
    for (let i = 0; i < files.length; i++) {
      checkAbort(ctx.signal);
      ctx.progress((i / files.length) * 0.8, `Preparing image ${i + 1} of ${files.length}`);
      images.push(await toEmbeddable(files[i]));
    }
    ctx.progress(0.9, "Building PDF…");
    const bytes = await pdfOp("imagesToPdf", images, {
      pageSize: o.pageSize as "fit" | "a4" | "letter",
      orientation: o.orientation as "auto" | "portrait" | "landscape",
      margin: Number(o.margin),
    });
    return [pdfOutput(bytes, outName(o, "images"))];
  },
});

export const pdfToImagesConfig = (format: "jpeg" | "png" | "choose"): BatchConfig => ({
  ...PDF,
  multiple: true,
  maxFiles: 20,
  maxSizeMB: 300,
  cta: format === "png" ? "Convert to PNG" : format === "jpeg" ? "Convert to JPG" : "Convert to images",
  fields: [
    ...(format === "choose"
      ? [{ key: "format", label: "Format", type: "segmented" as const, default: "jpeg", options: [{ value: "jpeg", label: "JPG" }, { value: "png", label: "PNG" }] }]
      : []),
    { key: "dpi", label: "Resolution", type: "segmented", default: "150", options: [{ value: "72", label: "72 DPI" }, { value: "150", label: "150 DPI" }, { value: "300", label: "300 DPI" }], help: "150 DPI suits screens; 300 DPI suits printing." },
    { key: "quality", label: "JPG quality", type: "range", min: 50, max: 100, default: 88, format: (v) => `${v}%`, showIf: (o) => (format === "choose" ? o.format === "jpeg" : format === "jpeg") },
    { key: "pages", label: "Pages (optional)", type: "text", default: "", placeholder: "All pages — or e.g. 1-3, 8", maxLength: 200 },
  ],
  each: (file, o, ctx) =>
    pdfToImages(file, { format: (format === "choose" ? o.format : format) as "jpeg" | "png", dpi: Number(o.dpi), quality: Number(o.quality ?? 90) / 100, pages: String(o.pages) }, ctx),
});

