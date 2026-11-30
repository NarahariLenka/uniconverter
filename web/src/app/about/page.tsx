import type { Metadata } from "next";
import Link from "next/link";
import { Prose } from "@/components/prose";
import { TOOLS, CATEGORIES } from "@/lib/tools/registry";

export const metadata: Metadata = {
  title: "How UniConvert Works",
  description: "The architecture behind UniConvert: which tools run in your browser, which use the processing server, and how to self-host the whole platform.",
  alternates: { canonical: "/about" },
};

export default function AboutPage() {
  return (
    <Prose title="How UniConvert works">
      <p>
        UniConvert brings {TOOLS.length} file tools together behind one consistent interface. The guiding rule is simple: <strong>if a browser can do the job well, the browser does it.</strong>{" "}
        Only work that genuinely needs server software leaves your device.
      </p>

      <h2>Where every tool runs</h2>
      <table>
        <thead>
          <tr>
            <th>Tool</th>
            <th>Category</th>
            <th>Runs on</th>
          </tr>
        </thead>
        <tbody>
          {TOOLS.map((t) => (
            <tr key={t.slug}>
              <td>
                <Link href={`/tools/${t.slug}`}>{t.name}</Link>
              </td>
              <td>{CATEGORIES.find((c) => c.id === t.category)?.name}</td>
              <td>{t.runtime === "browser" ? "Your browser" : "Processing server"}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>The technology</h2>
      <ul>
        <li><strong>PDF:</strong> pdf-lib (editing, encryption) in a Web Worker; Mozilla PDF.js for rendering and previews.</li>
        <li><strong>Images:</strong> the browser&apos;s native Canvas and image decoders; libheif (WebAssembly) for HEIC.</li>
        <li><strong>Audio &amp; video:</strong> FFmpeg compiled to WebAssembly (ffmpeg.wasm), running in a Web Worker.</li>
        <li><strong>OCR:</strong> Tesseract (WebAssembly) via tesseract.js.</li>
        <li><strong>Spreadsheets &amp; Word text:</strong> SheetJS and mammoth.js.</li>
        <li><strong>Server:</strong> Python FastAPI with LibreOffice (headless), pdf2docx, pdfplumber and yt-dlp + FFmpeg, packaged in Docker.</li>
      </ul>

      <h2 id="self-host">Self-hosting and enabling server tools</h2>
      <p>
        The website works on its own: every in-browser tool is fully functional without a backend. To enable the {TOOLS.filter((t) => t.runtime === "server").length} server tools, run the
        UniConvert API container (see <code>DEPLOYMENT.md</code> in the repository) and set <code>NEXT_PUBLIC_API_URL</code> to its address when building the website. The API runs on any host
        that can run Docker, including free tiers such as Hugging Face Spaces.
      </p>
    </Prose>
  );
}
