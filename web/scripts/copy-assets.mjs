// Copies runtime assets that must be served from our own origin (same-origin
// workers are required by CSP and avoid bundler quirks with worker URLs).
import { cpSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const nm = join(root, "node_modules");
const out = join(root, "public", "vendor");

const copies = [
  ["pdfjs-dist/build/pdf.worker.min.mjs", "pdfjs/pdf.worker.min.mjs"],
  ["pdfjs-dist/standard_fonts", "pdfjs/standard_fonts"],
  ["pdfjs-dist/cmaps", "pdfjs/cmaps"],
  ["pdfjs-dist/wasm", "pdfjs/wasm"],
  // ffmpeg.wasm wrapper (the ~31 MB core itself is fetched on demand from jsDelivr, pinned).
  // The whole ESM build is served as-is and imported at runtime, because its
  // internal `new Worker(new URL(...))` cannot be statically bundled.
  ["@ffmpeg/ffmpeg/dist/esm", "ffmpeg"],
];

for (const [from, to] of copies) {
  const src = join(nm, from);
  if (!existsSync(src)) {
    console.warn(`[copy-assets] missing ${from}, skipping`);
    continue;
  }
  const dest = join(out, to);
  mkdirSync(dirname(dest), { recursive: true });
  // Only runtime files: skip TypeScript declarations and source maps.
  cpSync(src, dest, { recursive: true, filter: (f) => !/\.d\.m?ts$|\.map$/.test(f) });
}
console.log("[copy-assets] vendor assets ready");
