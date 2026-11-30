/**
 * Pure PDF operations built on pdf-lib (@cantoo fork, MIT, adds encryption).
 * No DOM access: this module runs inside a Web Worker and in Node tests.
 */
import {
  PDFDocument,
  StandardFonts,
  degrees,
  rgb,
  type PDFFont,
  type PDFPage,
  EncryptedPDFError,
} from "@cantoo/pdf-lib";
import fontkit from "@pdf-lib/fontkit";

export class PdfOpError extends Error {
  constructor(
    message: string,
    public code: "encrypted" | "wrong-password" | "invalid" | "bad-input" | "too-large" = "invalid",
  ) {
    super(message);
  }
}

/** Safety limits against PDF bombs and runaway memory in the tab. */
export const LIMITS = {
  maxPages: 2000,
  maxMergeFiles: 100,
};

type Bytes = Uint8Array | ArrayBuffer;

export async function loadPdf(bytes: Bytes, password?: string): Promise<PDFDocument> {
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(bytes, {
      ...(password !== undefined ? { password } : {}),
      updateMetadata: false,
      throwOnInvalidObject: false,
    });
  } catch (err) {
    if (err instanceof EncryptedPDFError || /encrypt/i.test(String((err as Error)?.message))) {
      throw new PdfOpError(
        password !== undefined
          ? "The password is incorrect, or this PDF uses an encryption method that is not supported."
          : "This PDF is password-protected. Use the Unlock PDF tool with the correct password first.",
        password !== undefined ? "wrong-password" : "encrypted",
      );
    }
    if (/password/i.test(String((err as Error)?.message))) {
      throw new PdfOpError("The password is incorrect.", "wrong-password");
    }
    throw new PdfOpError("This file could not be read as a PDF. It may be corrupted or not a PDF at all.", "invalid");
  }
  const count = doc.getPageCount();
  if (count === 0) throw new PdfOpError("This PDF has no pages.", "invalid");
  if (count > LIMITS.maxPages) {
    throw new PdfOpError(`This PDF has ${count} pages; the limit is ${LIMITS.maxPages}.`, "too-large");
  }
  return doc;
}

export async function getInfo(bytes: Bytes) {
  const probe = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false, throwOnInvalidObject: false }).catch(() => {
    throw new PdfOpError("This file could not be read as a PDF.", "invalid");
  });
  return {
    pageCount: probe.getPageCount(),
    encrypted: probe.isEncrypted,
  };
}

const save = (doc: PDFDocument) => doc.save({ useObjectStreams: true });

async function copyInto(target: PDFDocument, source: PDFDocument, indices: number[]) {
  const pages = await target.copyPages(source, indices);
  pages.forEach((p) => target.addPage(p));
  return pages;
}

function assertIndices(indices: number[], count: number) {
  if (!indices.length) throw new PdfOpError("Select at least one page.", "bad-input");
  for (const i of indices) {
    if (!Number.isInteger(i) || i < 0 || i >= count) throw new PdfOpError(`Page ${i + 1} does not exist.`, "bad-input");
  }
}

/* ---------------------------------------------------------------- merge */

export async function merge(files: Bytes[]): Promise<Uint8Array> {
  if (files.length < 2) throw new PdfOpError("Add at least two PDFs to merge.", "bad-input");
  if (files.length > LIMITS.maxMergeFiles) throw new PdfOpError(`You can merge up to ${LIMITS.maxMergeFiles} files at once.`, "too-large");
  const out = await PDFDocument.create();
  let total = 0;
  for (let i = 0; i < files.length; i++) {
    let src: PDFDocument;
    try {
      src = await loadPdf(files[i]);
    } catch (e) {
      throw new PdfOpError(`File ${i + 1}: ${(e as Error).message}`, (e as PdfOpError).code);
    }
    total += src.getPageCount();
    if (total > LIMITS.maxPages) throw new PdfOpError(`The merged document would exceed ${LIMITS.maxPages} pages.`, "too-large");
    await copyInto(out, src, src.getPageIndices());
  }
  return save(out);
}

/* ----------------------------------------------------- page selection ops */

export interface PageSpec {
  index: number; // 0-based index in the source document
  rotation?: number; // extra rotation in degrees (multiple of 90)
}

/** Builds a new document from an ordered list of source pages (reorder / rotate / delete in one step). */
export async function organize(bytes: Bytes, pages: PageSpec[]): Promise<Uint8Array> {
  const src = await loadPdf(bytes);
  assertIndices(
    pages.map((p) => p.index),
    src.getPageCount(),
  );
  const out = await PDFDocument.create();
  const copied = await out.copyPages(
    src,
    pages.map((p) => p.index),
  );
  copied.forEach((page, i) => {
    const extra = normaliseAngle(pages[i].rotation ?? 0);
    if (extra) page.setRotation(degrees(normaliseAngle(page.getRotation().angle + extra)));
    out.addPage(page);
  });
  return save(out);
}

export async function extractPages(bytes: Bytes, indices: number[]): Promise<Uint8Array> {
  return organize(
    bytes,
    indices.map((index) => ({ index })),
  );
}

export async function deletePages(bytes: Bytes, indices: number[]): Promise<Uint8Array> {
  const src = await loadPdf(bytes);
  const count = src.getPageCount();
  assertIndices(indices, count);
  const remove = new Set(indices);
  if (remove.size >= count) throw new PdfOpError("You cannot delete every page — at least one page must remain.", "bad-input");
  const keep = src.getPageIndices().filter((i) => !remove.has(i));
  return organize(
    bytes,
    keep.map((index) => ({ index })),
  );
}

export async function rotate(bytes: Bytes, angle: number, indices?: number[]): Promise<Uint8Array> {
  const doc = await loadPdf(bytes);
  const targets = indices ?? doc.getPageIndices();
  assertIndices(targets, doc.getPageCount());
  for (const i of targets) {
    const page = doc.getPage(i);
    page.setRotation(degrees(normaliseAngle(page.getRotation().angle + angle)));
  }
  return save(doc);
}

function normaliseAngle(a: number) {
  const r = Math.round(a / 90) * 90;
  return ((r % 360) + 360) % 360;
}

export type SplitMode =
  | { kind: "ranges"; ranges: { start: number; end: number }[] } // 1-based inclusive
  | { kind: "every"; size: number }
  | { kind: "each" };

export async function split(bytes: Bytes, mode: SplitMode): Promise<{ label: string; bytes: Uint8Array }[]> {
  const src = await loadPdf(bytes);
  const count = src.getPageCount();
  let groups: { start: number; end: number }[];
  if (mode.kind === "ranges") groups = mode.ranges;
  else if (mode.kind === "each") groups = Array.from({ length: count }, (_, i) => ({ start: i + 1, end: i + 1 }));
  else {
    if (!Number.isInteger(mode.size) || mode.size < 1) throw new PdfOpError("Pages per file must be a whole number of at least 1.", "bad-input");
    groups = [];
    for (let s = 1; s <= count; s += mode.size) groups.push({ start: s, end: Math.min(count, s + mode.size - 1) });
  }
  if (groups.length > LIMITS.maxPages) throw new PdfOpError("Too many output files.", "too-large");
  const results: { label: string; bytes: Uint8Array }[] = [];
  for (const g of groups) {
    const out = await PDFDocument.create();
    const idx = Array.from({ length: g.end - g.start + 1 }, (_, k) => g.start - 1 + k);
    assertIndices(idx, count);
    await copyInto(out, src, idx);
    results.push({ label: g.start === g.end ? `page-${g.start}` : `pages-${g.start}-${g.end}`, bytes: await save(out) });
  }
  return results;
}

/* --------------------------------------------------------------- stamps */

async function embedTextFont(doc: PDFDocument, text: string, fontBytes?: ArrayBuffer): Promise<PDFFont> {
  // Standard fonts only cover WinAnsi; embed Noto Sans for anything else.
   
  const needsUnicode = /[^\u0000-ÿ]/.test(text);
  if (needsUnicode && fontBytes) {
    doc.registerFontkit(fontkit);
    // subset: false — fontkit's subsetter crashes on Noto Sans (verified in tests).
    return doc.embedFont(fontBytes, { subset: false });
  }
  if (needsUnicode) throw new PdfOpError("This text contains characters that need an embedded font, which failed to load.", "bad-input");
  return doc.embedFont(StandardFonts.Helvetica);
}

function hexToRgb(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  const n = m ? parseInt(m[1], 16) : 0;
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

/** Size of the page as the user sees it (accounts for /Rotate). */
function visualSize(page: PDFPage) {
  const { width, height } = page.getSize();
  const rot = normaliseAngle(page.getRotation().angle);
  return rot === 90 || rot === 270 ? { width: height, height: width, rot } : { width, height, rot };
}

/** Maps a point in visual (as-displayed) coordinates to the page's unrotated coordinate space. */
function toPageSpace(page: PDFPage, x: number, y: number) {
  const { width, height } = page.getSize();
  switch (normaliseAngle(page.getRotation().angle)) {
    case 90:
      return { x: width - y, y: x };
    case 180:
      return { x: width - x, y: height - y };
    case 270:
      return { x: y, y: height - x };
    default:
      return { x, y };
  }
}

export interface PageNumberOptions {
  position: "bottom-center" | "bottom-right" | "bottom-left" | "top-center" | "top-right" | "top-left";
  format: "n" | "n-of-total" | "page-n" | "page-n-of-total";
  startAt: number;
  fontSize: number;
  margin: number;
  color: string;
  indices?: number[];
}

export async function addPageNumbers(bytes: Bytes, o: PageNumberOptions, fontBytes?: ArrayBuffer): Promise<Uint8Array> {
  const doc = await loadPdf(bytes);
  const font = await embedTextFont(doc, "Page 0123456789 of", fontBytes);
  const pages = doc.getPages();
  const targets = o.indices ?? pages.map((_, i) => i);
  assertIndices(targets, pages.length);
  const total = targets.length + o.startAt - 1;
  targets.forEach((pageIndex, k) => {
    const page = pages[pageIndex];
    const n = o.startAt + k;
    const label =
      o.format === "n" ? `${n}` : o.format === "n-of-total" ? `${n} / ${total}` : o.format === "page-n" ? `Page ${n}` : `Page ${n} of ${total}`;
    const tw = font.widthOfTextAtSize(label, o.fontSize);
    const { width, height, rot } = visualSize(page);
    const [v, h] = o.position.split("-") as ["top" | "bottom", "left" | "center" | "right"];
    const vx = h === "left" ? o.margin : h === "right" ? width - o.margin - tw : (width - tw) / 2;
    const vy = v === "bottom" ? o.margin : height - o.margin - o.fontSize;
    const p = toPageSpace(page, vx, vy);
    page.drawText(label, { x: p.x, y: p.y, size: o.fontSize, font, color: hexToRgb(o.color), rotate: degrees(rot) });
  });
  return save(doc);
}

export interface WatermarkOptions {
  text: string;
  fontSize: number;
  opacity: number; // 0..1
  angle: number; // degrees, visual
  color: string;
  layout: "center" | "tile";
}

export async function watermark(bytes: Bytes, o: WatermarkOptions, fontBytes?: ArrayBuffer): Promise<Uint8Array> {
  const text = o.text.trim();
  if (!text) throw new PdfOpError("Enter watermark text.", "bad-input");
  if (text.length > 200) throw new PdfOpError("Watermark text must be 200 characters or fewer.", "bad-input");
  const doc = await loadPdf(bytes);
  const font = await embedTextFont(doc, text, fontBytes);
  const color = hexToRgb(o.color);
  const tw = font.widthOfTextAtSize(text, o.fontSize);
  const rad = (o.angle * Math.PI) / 180;
  for (const page of doc.getPages()) {
    const { width, height, rot } = visualSize(page);
    const stamp = (cx: number, cy: number) => {
      // Start point so that the text's centre lands on (cx, cy) after rotation.
      const sx = cx - (Math.cos(rad) * tw) / 2 + (Math.sin(rad) * o.fontSize) / 3;
      const sy = cy - (Math.sin(rad) * tw) / 2 - (Math.cos(rad) * o.fontSize) / 3;
      const p = toPageSpace(page, sx, sy);
      page.drawText(text, { x: p.x, y: p.y, size: o.fontSize, font, color, opacity: o.opacity, rotate: degrees(o.angle + rot) });
    };
    if (o.layout === "center") stamp(width / 2, height / 2);
    else {
      const stepX = Math.max(tw * 0.9, 120);
      const stepY = Math.max(o.fontSize * 4, 100);
      for (let y = stepY / 2; y < height + stepY; y += stepY) {
        for (let x = stepX / 2; x < width + stepX; x += stepX) stamp(x, y);
      }
    }
  }
  return save(doc);
}

/* ------------------------------------------------------------- security */

export interface ProtectOptions {
  userPassword: string;
  ownerPassword?: string;
  allowPrinting: boolean;
  allowCopying: boolean;
  allowModifying: boolean;
}

export async function protect(bytes: Bytes, o: ProtectOptions): Promise<Uint8Array> {
  if (o.userPassword.length < 4) throw new PdfOpError("Use a password with at least 4 characters.", "bad-input");
  if (o.userPassword.length > 127) throw new PdfOpError("Passwords are limited to 127 characters.", "bad-input");
  const doc = await loadPdf(bytes);
  doc.encrypt({
    userPassword: o.userPassword,
    ownerPassword: o.ownerPassword || o.userPassword,
    permissions: {
      printing: o.allowPrinting ? "highResolution" : false,
      copying: o.allowCopying,
      modifying: o.allowModifying,
      annotating: o.allowModifying,
      fillingForms: o.allowModifying,
      contentAccessibility: true,
      documentAssembly: o.allowModifying,
    },
  });
  return doc.save({ useObjectStreams: false });
}

export async function unlock(bytes: Bytes, password: string): Promise<Uint8Array> {
  const info = await getInfo(bytes);
  if (!info.encrypted) throw new PdfOpError("This PDF is not password-protected, so there is nothing to unlock.", "bad-input");
  const doc = await loadPdf(bytes, password);
  return save(doc);
}

/* ------------------------------------------------------------- metadata */

export interface PdfMetadata {
  title: string;
  author: string;
  subject: string;
  keywords: string;
  creator: string;
  producer: string;
}

export async function readMetadata(bytes: Bytes): Promise<PdfMetadata & { pageCount: number }> {
  const doc = await loadPdf(bytes);
  return {
    title: doc.getTitle() ?? "",
    author: doc.getAuthor() ?? "",
    subject: doc.getSubject() ?? "",
    keywords: doc.getKeywords() ?? "",
    creator: doc.getCreator() ?? "",
    producer: doc.getProducer() ?? "",
    pageCount: doc.getPageCount(),
  };
}

export async function writeMetadata(bytes: Bytes, m: PdfMetadata): Promise<Uint8Array> {
  const doc = await loadPdf(bytes);
  const clip = (s: string) => s.slice(0, 1000);
  doc.setTitle(clip(m.title));
  doc.setAuthor(clip(m.author));
  doc.setSubject(clip(m.subject));
  doc.setKeywords(
    m.keywords
      .split(",")
      .map((k) => k.trim())
      .filter(Boolean)
      .map(clip),
  );
  doc.setCreator(clip(m.creator));
  doc.setProducer(clip(m.producer));
  doc.setModificationDate(new Date());
  return save(doc);
}

/* -------------------------------------------------------- build from data */

export interface ImageInput {
  bytes: Uint8Array | ArrayBuffer;
  type: "png" | "jpeg";
}

export interface ImagesToPdfOptions {
  pageSize: "fit" | "a4" | "letter";
  orientation: "auto" | "portrait" | "landscape";
  margin: number; // points
}

const PAGE_SIZES = { a4: [595.28, 841.89], letter: [612, 792] } as const;

export async function imagesToPdf(images: ImageInput[], o: ImagesToPdfOptions): Promise<Uint8Array> {
  if (!images.length) throw new PdfOpError("Add at least one image.", "bad-input");
  const doc = await PDFDocument.create();
  for (const img of images) {
    const embedded = img.type === "png" ? await doc.embedPng(img.bytes) : await doc.embedJpg(img.bytes);
    const { width: iw, height: ih } = embedded;
    let pw: number, ph: number;
    if (o.pageSize === "fit") {
      pw = iw + o.margin * 2;
      ph = ih + o.margin * 2;
    } else {
      const [w, h] = PAGE_SIZES[o.pageSize];
      const landscape = o.orientation === "landscape" || (o.orientation === "auto" && iw > ih);
      [pw, ph] = landscape ? [h, w] : [w, h];
    }
    const page = doc.addPage([pw, ph]);
    const scale = Math.min((pw - o.margin * 2) / iw, (ph - o.margin * 2) / ih, o.pageSize === "fit" ? 1 : Infinity);
    const dw = iw * scale;
    const dh = ih * scale;
    page.drawImage(embedded, { x: (pw - dw) / 2, y: (ph - dh) / 2, width: dw, height: dh });
  }
  return save(doc);
}

export interface TextToPdfOptions {
  fontSize: number;
  pageSize: "a4" | "letter";
  margin: number;
}

/** Lays out plain text with word wrapping and pagination. */
export async function textToPdf(text: string, fontBytes: ArrayBuffer | undefined, o: TextToPdfOptions): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await embedTextFont(doc, text, fontBytes);
  const [pw, ph] = PAGE_SIZES[o.pageSize];
  const lineHeight = o.fontSize * 1.4;
  const maxWidth = pw - o.margin * 2;
  const normalised = text.replace(/\r\n?/g, "\n").replace(/\t/g, "    ");
  // Drop characters the font cannot render instead of failing the whole document.
  const charset = new Set(font.getCharacterSet());
  const safe = Array.from(normalised)
    .map((ch) => (ch === "\n" || charset.has(ch.codePointAt(0)!) ? ch : "?"))
    .join("");
  // Measuring is the expensive part (fontkit layout), so cache per token and
  // accumulate widths instead of re-measuring the whole line for every word.
  const widthCache = new Map<string, number>();
  const measure = (s: string) => {
    let w = widthCache.get(s);
    if (w === undefined) {
      w = font.widthOfTextAtSize(s, o.fontSize);
      if (widthCache.size < 50_000) widthCache.set(s, w);
    }
    return w;
  };
  const lines: string[] = [];
  for (const para of safe.split("\n")) {
    if (para === "") {
      lines.push("");
      continue;
    }
    let line = "";
    let lineW = 0;
    for (const word of para.split(/(\s+)/)) {
      if (!word) continue;
      const ww = measure(word);
      if (lineW + ww <= maxWidth) {
        line += word;
        lineW += ww;
        continue;
      }
      if (line.trim()) lines.push(line.trimEnd());
      line = word.trimStart();
      // Hard-break words that are wider than the line.
      while (measure(line) > maxWidth) {
        let cut = line.length;
        while (cut > 1 && font.widthOfTextAtSize(line.slice(0, cut), o.fontSize) > maxWidth) cut--;
        lines.push(line.slice(0, cut));
        line = line.slice(cut);
      }
      lineW = measure(line);
    }
    lines.push(line.trimEnd());
  }
  const perPage = Math.max(1, Math.floor((ph - o.margin * 2) / lineHeight));
  if (lines.length / perPage > LIMITS.maxPages) throw new PdfOpError("This text is too long to convert.", "too-large");
  for (let i = 0; i < Math.max(lines.length, 1); i += perPage) {
    const page = doc.addPage([pw, ph]);
    lines.slice(i, i + perPage).forEach((l, k) => {
      if (l) page.drawText(l, { x: o.margin, y: ph - o.margin - o.fontSize - k * lineHeight, size: o.fontSize, font });
    });
  }
  return save(doc);
}

/** Lossless structural optimisation: object streams + dropping unused objects. */
export async function optimise(bytes: Bytes): Promise<Uint8Array> {
  const src = await loadPdf(bytes);
  const out = await PDFDocument.create();
  await copyInto(out, src, src.getPageIndices());
  out.setTitle(src.getTitle() ?? "");
  if (src.getAuthor()) out.setAuthor(src.getAuthor()!);
  return save(out);
}

/** Rebuilds a PDF from pre-rendered JPEG page images (lossy compression). */
export async function pdfFromPageImages(pages: { jpeg: Uint8Array | ArrayBuffer; width: number; height: number }[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (const p of pages) {
    const img = await doc.embedJpg(p.jpeg);
    const page = doc.addPage([p.width, p.height]);
    page.drawImage(img, { x: 0, y: 0, width: p.width, height: p.height });
  }
  return save(doc);
}
