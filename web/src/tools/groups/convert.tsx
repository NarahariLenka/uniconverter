"use client";
import { BatchTool } from "../framework/batch-tool";
import type { BatchConfig, Ctx, Output } from "../framework/types";
import { imagesToPdfConfig, pdfToImagesConfig } from "../factories";
import { checkAbort, pdfOutput, readBuf } from "../shared";
import { pdfOp, fontIfNeeded, ToolError } from "@/lib/pdf/client";
import { openPdf, renderPage, canvasToBlob, releaseCanvas } from "@/lib/pdf/render";
import { convertOnServer } from "@/lib/api";
import { baseName, KIND_GROUPS, sniffFile } from "@/lib/files";

/* ------------------------------------------------------------ server */

function serverConfig(o: {
  endpoint: string;
  ext: string;
  accept: BatchConfig["accept"];
  extensions: string[];
  acceptAttr: string;
  acceptLabel: string;
  cta: string;
  maxSizeMB?: number;
  preview?: BatchConfig["preview"];
}): BatchConfig {
  return {
    accept: o.accept,
    extensions: o.extensions,
    acceptAttr: o.acceptAttr,
    acceptLabel: o.acceptLabel,
    multiple: true,
    maxFiles: 10,
    maxSizeMB: o.maxSizeMB ?? 50,
    preview: o.preview ?? "doc",
    cta: o.cta,
    server: true,
    each: async (file, _opts, ctx) => {
      ctx.progress(0, "Uploading…");
      const { blob, filename } = await convertOnServer(
        o.endpoint,
        file,
        {},
        {
          signal: ctx.signal,
          onProgress: (p) =>
            p.phase === "upload"
              ? ctx.progress(p.ratio * 0.4, `Uploading… ${Math.round(p.ratio * 100)}%`)
              : p.phase === "processing"
                ? ctx.progress(null, "Converting on the server…")
                : ctx.progress(0.9 + p.ratio * 0.1, "Downloading result…"),
        },
      );
      return [{ name: filename ?? `${baseName(file.name)}.${o.ext}`, blob }];
    },
  };
}

/* ------------------------------------------------------ PDF -> PPTX */

async function pdfToPptx(file: File, dpi: number, ctx: Ctx): Promise<Output[]> {
  const doc = await openPdf(await readBuf(file));
  try {
    const { default: PptxGenJS } = await import("pptxgenjs");
    const pptx = new PptxGenJS();
    const first = (await doc.getPage(1)).getViewport({ scale: 1 });
    const slideW = 10;
    const slideH = (first.height / first.width) * slideW;
    pptx.defineLayout({ name: "PDF", width: slideW, height: slideH });
    pptx.layout = "PDF";
    pptx.title = baseName(file.name);
    for (let n = 1; n <= doc.numPages; n++) {
      checkAbort(ctx.signal);
      ctx.progress((n - 1) / doc.numPages, `Rendering page ${n} of ${doc.numPages}`);
      const page = await doc.getPage(n);
      const vp = page.getViewport({ scale: 1 });
      const canvas = await renderPage(page, dpi / 72);
      const blob = await canvasToBlob(canvas, "image/jpeg", 0.88);
      releaseCanvas(canvas);
      page.cleanup();
      const dataUrl = await new Promise<string>((res, rej) => {
        const r = new FileReader();
        r.onload = () => res(r.result as string);
        r.onerror = () => rej(new ToolError("Could not encode a slide image."));
        r.readAsDataURL(blob);
      });
      // Fit each page inside the slide, preserving its aspect ratio.
      const scale = Math.min(slideW / vp.width, slideH / vp.height);
      const w = vp.width * scale;
      const h = vp.height * scale;
      pptx.addSlide().addImage({ data: dataUrl, x: (slideW - w) / 2, y: (slideH - h) / 2, w, h });
    }
    ctx.progress(0.97, "Packaging presentation…");
    const out = (await pptx.write({ outputType: "blob" })) as Blob;
    return [{ name: `${baseName(file.name)}.pptx`, blob: out }];
  } finally {
    await doc.loadingTask.destroy();
  }
}

/* ------------------------------------------------------------- text */

async function decodeText(file: File): Promise<string> {
  const buf = new Uint8Array(await file.arrayBuffer());
  // UTF-8 (with or without BOM); fall back to Windows-1252 for legacy files.
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buf).replace(/^﻿/, "");
  } catch {
    return new TextDecoder("windows-1252").decode(buf);
  }
}

function detectDelimiter(text: string): string {
  const lines = text.split(/\r?\n/).slice(0, 10).filter(Boolean);
  const candidates = [",", ";", "\t", "|"];
  let best = ",";
  let bestScore = 0;
  for (const d of candidates) {
    const counts = lines.map((l) => l.split(d).length - 1);
    const min = Math.min(...counts);
    const consistent = counts.every((c) => c === counts[0]);
    const score = min * (consistent ? 2 : 1);
    if (score > bestScore) {
      best = d;
      bestScore = score;
    }
  }
  return best;
}

/* -------------------------------------------------------------- OCR */

const OCR_LANGS = [
  { value: "eng", label: "English" },
  { value: "spa", label: "Spanish" },
  { value: "fra", label: "French" },
  { value: "deu", label: "German" },
  { value: "por", label: "Portuguese" },
  { value: "ita", label: "Italian" },
  { value: "nld", label: "Dutch" },
  { value: "hin", label: "Hindi" },
  { value: "ara", label: "Arabic" },
  { value: "rus", label: "Russian" },
  { value: "chi_sim", label: "Chinese (Simplified)" },
  { value: "jpn", label: "Japanese" },
];

type TessWorker = Awaited<ReturnType<typeof import("tesseract.js")["createWorker"]>>;
let ocrWorker: { lang: string; worker: TessWorker } | null = null;
let ocrProgress: ((p: number, status: string) => void) | null = null;

async function getOcrWorker(lang: string) {
  if (ocrWorker?.lang === lang) return ocrWorker.worker;
  await ocrWorker?.worker.terminate();
  ocrWorker = null;
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker(lang, 1, {
    logger: (m: { status: string; progress: number }) => ocrProgress?.(m.progress, m.status),
    errorHandler: () => {},
  });
  ocrWorker = { lang, worker };
  return worker;
}

function stopOcr() {
  ocrWorker?.worker.terminate();
  ocrWorker = null;
}

async function ocrFile(file: File, lang: string, output: string, ctx: Ctx): Promise<Output[]> {
  const kind = await sniffFile(file);
  const images: Blob[] = [];
  let pageTotal = 1;
  ocrProgress = (p, status) => {
    if (/loading|initializ/i.test(status)) ctx.progress(null, "Loading OCR engine & language data (first use)…");
  };
  const worker = await getOcrWorker(lang);
  checkAbort(ctx.signal);
  const texts: string[] = [];
  const pdfPages: Uint8Array[] = [];
  const doPage = async (img: Blob | HTMLCanvasElement, n: number) => {
    ocrProgress = (p, status) => {
      if (status === "recognizing text") ctx.progress((n - 1 + p) / pageTotal, `Recognising page ${n} of ${pageTotal}`);
    };
    const { data } = await worker.recognize(img, { pdfTitle: baseName(file.name) }, { text: true, pdf: output !== "txt" });
    texts.push(pageTotal > 1 ? `--- Page ${n} ---\n${data.text.trim()}` : data.text.trim());
    if (data.pdf) pdfPages.push(new Uint8Array(data.pdf));
  };
  if (kind === "pdf") {
    const doc = await openPdf(await readBuf(file));
    try {
      pageTotal = doc.numPages;
      for (let n = 1; n <= doc.numPages; n++) {
        checkAbort(ctx.signal);
        const page = await doc.getPage(n);
        const canvas = await renderPage(page, 300 / 72);
        page.cleanup();
        await doPage(canvas, n);
        releaseCanvas(canvas);
      }
    } finally {
      await doc.loadingTask.destroy();
    }
  } else if (kind === "heic") {
    const { transformImage } = await import("@/lib/image/ops");
    images.push((await transformImage(file, { format: "png", quality: 1 })).blob);
    await doPage(images[0], 1);
  } else {
    await doPage(file, 1);
  }
  ocrProgress = null;
  const outputs: Output[] = [];
  const text = texts.join("\n\n");
  if (output !== "pdf") outputs.push({ name: `${baseName(file.name)}-ocr.txt`, blob: new Blob([text], { type: "text/plain;charset=utf-8" }), note: text.trim() ? `${text.trim().split(/\s+/).length} words` : "No text found" });
  if (output !== "txt" && pdfPages.length) {
    const bytes = pdfPages.length === 1 ? pdfPages[0] : await pdfOp("merge", pdfPages.map((p) => p.buffer.slice(p.byteOffset, p.byteOffset + p.byteLength) as ArrayBuffer));
    outputs.push(pdfOutput(bytes, `${baseName(file.name)}-searchable.pdf`, "Searchable PDF"));
  }
  return outputs;
}

/* ----------------------------------------------------------- configs */

const OFFICE = ["zip", "ole", "text"] as BatchConfig["accept"];

const configs: Record<string, BatchConfig> = {
  "pdf-to-word": serverConfig({ endpoint: "/api/convert/pdf-to-docx", ext: "docx", accept: KIND_GROUPS.pdf, extensions: ["pdf"], acceptAttr: "application/pdf,.pdf", acceptLabel: "PDF files · up to 50 pages", cta: "Convert to Word", preview: "pdf" }),
  "word-to-pdf": serverConfig({ endpoint: "/api/convert/office-to-pdf", ext: "pdf", accept: OFFICE, extensions: ["docx", "doc", "odt", "rtf"], acceptAttr: ".docx,.doc,.odt,.rtf", acceptLabel: "DOCX, DOC, ODT, RTF", cta: "Convert to PDF" }),
  "pdf-to-excel": serverConfig({ endpoint: "/api/convert/pdf-to-xlsx", ext: "xlsx", accept: KIND_GROUPS.pdf, extensions: ["pdf"], acceptAttr: "application/pdf,.pdf", acceptLabel: "PDF files · up to 50 pages", cta: "Convert to Excel", preview: "pdf" }),
  "excel-to-pdf": serverConfig({ endpoint: "/api/convert/office-to-pdf", ext: "pdf", accept: OFFICE, extensions: ["xlsx", "xls", "ods"], acceptAttr: ".xlsx,.xls,.ods", acceptLabel: "XLSX, XLS, ODS", cta: "Convert to PDF" }),
  "powerpoint-to-pdf": serverConfig({ endpoint: "/api/convert/office-to-pdf", ext: "pdf", accept: OFFICE, extensions: ["pptx", "ppt", "odp"], acceptAttr: ".pptx,.ppt,.odp", acceptLabel: "PPTX, PPT, ODP", cta: "Convert to PDF" }),
  "html-to-pdf": serverConfig({ endpoint: "/api/convert/html-to-pdf", ext: "pdf", accept: ["text"], extensions: ["html", "htm"], acceptAttr: ".html,.htm,text/html", acceptLabel: "HTML files", cta: "Convert to PDF", maxSizeMB: 5 }),

  "pdf-to-powerpoint": {
    accept: KIND_GROUPS.pdf,
    acceptAttr: "application/pdf,.pdf",
    acceptLabel: "PDF files",
    preview: "pdf",
    multiple: true,
    maxFiles: 10,
    maxSizeMB: 200,
    cta: "Convert to PowerPoint",
    fields: [{ key: "dpi", label: "Slide image quality", type: "segmented", default: "150", options: [{ value: "110", label: "Standard" }, { value: "150", label: "High" }, { value: "220", label: "Print" }] }],
    each: (file, o, ctx) => pdfToPptx(file, Number(o.dpi), ctx),
  },
  "pdf-to-jpg": pdfToImagesConfig("jpeg"),
  "pdf-to-png": pdfToImagesConfig("png"),
  "jpg-to-pdf": imagesToPdfConfig(KIND_GROUPS.jpeg, "JPG / JPEG images", "image/jpeg,.jpg,.jpeg"),
  "png-to-pdf": imagesToPdfConfig(KIND_GROUPS.png, "PNG images", "image/png,.png"),

  "word-to-txt": {
    accept: ["zip"],
    extensions: ["docx"],
    acceptAttr: ".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    acceptLabel: "DOCX files",
    preview: "doc",
    multiple: true,
    maxFiles: 50,
    maxSizeMB: 100,
    cta: "Extract text",
    each: async (file, _o, ctx) => {
      ctx.progress(null, "Reading document…");
      const mammoth = await import("mammoth");
      let value: string;
      try {
        ({ value } = await mammoth.extractRawText({ arrayBuffer: await readBuf(file) }));
      } catch {
        throw new ToolError("This file could not be read as a Word document. It may be corrupted or not a DOCX file.");
      }
      const text = value.replace(/\n{3,}/g, "\n\n").trim();
      return [{ name: `${baseName(file.name)}.txt`, blob: new Blob([text], { type: "text/plain;charset=utf-8" }), note: `${text ? text.split(/\s+/).length : 0} words` }];
    },
  },

  "txt-to-pdf": {
    accept: ["text"],
    acceptAttr: ".txt,.text,.md,.log,.csv,.json,.xml,.yml,.yaml,.ini,text/plain",
    acceptLabel: "Plain-text files",
    preview: "doc",
    multiple: true,
    maxFiles: 50,
    maxSizeMB: 20,
    cta: "Convert to PDF",
    fields: [
      { key: "fontSize", label: "Font size", type: "segmented", default: "11", options: [{ value: "9", label: "Small" }, { value: "11", label: "Normal" }, { value: "14", label: "Large" }] },
      { key: "pageSize", label: "Page size", type: "segmented", default: "a4", options: [{ value: "a4", label: "A4" }, { value: "letter", label: "Letter" }] },
    ],
    each: async (file, o, ctx) => {
      ctx.progress(null, "Laying out pages…");
      const text = await decodeText(file);
      const bytes = await pdfOp("textToPdf", text, await fontIfNeeded(text), { fontSize: Number(o.fontSize), pageSize: o.pageSize as "a4" | "letter", margin: 56 });
      return [pdfOutput(bytes, `${baseName(file.name)}.pdf`)];
    },
  },

  "csv-to-excel": {
    accept: ["text"],
    acceptAttr: ".csv,.tsv,.txt,text/csv",
    acceptLabel: "CSV / TSV files",
    preview: "doc",
    multiple: true,
    maxFiles: 50,
    maxSizeMB: 50,
    cta: "Convert to Excel",
    fields: [
      { key: "delimiter", label: "Delimiter", type: "select", default: "auto", options: [{ value: "auto", label: "Detect automatically" }, { value: ",", label: "Comma ( , )" }, { value: ";", label: "Semicolon ( ; )" }, { value: "\t", label: "Tab" }, { value: "|", label: "Pipe ( | )" }] },
      { key: "raw", label: "Keep everything as text (no number/date conversion)", type: "checkbox", default: false },
    ],
    each: async (file, o, ctx) => {
      ctx.progress(null, "Parsing CSV…");
      const XLSX = await import("xlsx");
      const text = await decodeText(file);
      const FS = o.delimiter === "auto" ? detectDelimiter(text) : String(o.delimiter);
      const wb = XLSX.read(text, { type: "string", FS, raw: Boolean(o.raw), dense: true } as Parameters<typeof XLSX.read>[1]);
      const out = XLSX.write(wb, { bookType: "xlsx", type: "array", compression: true }) as ArrayBuffer;
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rows = ws?.["!ref"] ? XLSX.utils.decode_range(ws["!ref"]).e.r + 1 : 0;
      return [{ name: `${baseName(file.name)}.xlsx`, blob: new Blob([out], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), note: `${rows} rows · delimiter “${FS === "\t" ? "tab" : FS}”` }];
    },
  },

  "excel-to-csv": {
    accept: ["zip", "ole"],
    extensions: ["xlsx", "xls", "ods", "xlsm", "xlsb"],
    acceptAttr: ".xlsx,.xls,.ods,.xlsm,.xlsb",
    acceptLabel: "XLSX, XLS, ODS",
    preview: "doc",
    multiple: true,
    maxFiles: 20,
    maxSizeMB: 50,
    cta: "Convert to CSV",
    fields: [
      { key: "delimiter", label: "Delimiter", type: "segmented", default: ",", options: [{ value: ",", label: "Comma" }, { value: ";", label: "Semicolon" }, { value: "\t", label: "Tab" }] },
      { key: "bom", label: "Add UTF-8 BOM (helps Excel open accented characters)", type: "checkbox", default: true },
    ],
    each: async (file, o, ctx) => {
      ctx.progress(null, "Reading workbook…");
      const XLSX = await import("xlsx");
      let wb;
      try {
        wb = XLSX.read(await readBuf(file), { type: "array", dense: true, cellFormula: false, cellHTML: false });
      } catch {
        throw new ToolError("This workbook could not be read. It may be corrupted or password-protected.");
      }
      const outs: Output[] = [];
      for (const name of wb.SheetNames) {
        const csv = XLSX.utils.sheet_to_csv(wb.Sheets[name], { FS: String(o.delimiter), blankrows: false });
        if (!csv.trim() && wb.SheetNames.length > 1) continue;
        const body = (o.bom ? "﻿" : "") + csv;
        outs.push({ name: wb.SheetNames.length > 1 ? `${baseName(file.name)}-${name}.csv` : `${baseName(file.name)}.csv`, blob: new Blob([body], { type: "text/csv;charset=utf-8" }), note: `Sheet “${name}”` });
      }
      if (!outs.length) throw new ToolError("This workbook has no data.");
      return outs;
    },
  },

  ocr: {
    accept: ["pdf", "png", "jpeg", "webp", "bmp", "gif", "heic"],
    acceptAttr: "application/pdf,image/*,.heic,.heif",
    acceptLabel: "PDF, JPG, PNG, WebP, HEIC",
    preview: "image",
    multiple: true,
    maxFiles: 20,
    maxSizeMB: 100,
    cta: "Recognise text",
    fields: [
      { key: "lang", label: "Document language", type: "select", default: "eng", options: OCR_LANGS },
      { key: "output", label: "Output", type: "segmented", default: "both", options: [{ value: "txt", label: "Text" }, { value: "pdf", label: "Searchable PDF" }, { value: "both", label: "Both" }] },
    ],
    each: (file, o, ctx) => ocrFile(file, String(o.lang), String(o.output), ctx),
    onCancel: stopOcr,
  },
};

export default function ConvertGroup({ slug }: { slug: string }) {
  const config = configs[slug];
  if (!config) throw new ToolError(`Unknown tool ${slug}`);
  return <BatchTool slug={slug} config={config} />;
}
