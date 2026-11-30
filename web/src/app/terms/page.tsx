import type { Metadata } from "next";
import { Prose } from "@/components/prose";

export const metadata: Metadata = {
  title: "Terms of Use",
  description: "The terms for using UniConvert, including acceptable use of the media downloader.",
  alternates: { canonical: "/terms" },
};

export default function TermsPage() {
  return (
    <Prose title="Terms of Use" updated="30 November 2026">
      <p>By using UniConvert you agree to these terms. They are written to be read.</p>

      <h2>1. The service</h2>
      <p>
        UniConvert provides free tools to convert, edit and download files. It is provided &ldquo;as is&rdquo;, without warranty of any kind. Conversions may not perfectly preserve formatting,
        and sites supported by the downloader can change at any time. Keep your originals.
      </p>

      <h2>2. Your content and your responsibility</h2>
      <ul>
        <li>You keep all rights to the files you process. We claim no ownership or licence over them.</li>
        <li>You must only process files you have the right to use.</li>
        <li>Do not use the service to infringe copyright, violate privacy, or break any law.</li>
      </ul>

      <h2>3. Media downloader — acceptable use</h2>
      <ul>
        <li>Only download media that you own, that is licensed for reuse (for example Creative Commons or public domain), or that you have the rights holder&apos;s permission to download.</li>
        <li>You are responsible for complying with the terms of the platform hosting the content and with the copyright law of your country.</li>
        <li>
          The downloader does not and will not bypass DRM, paywalls, logins, private-account restrictions, geo-blocking or any other access control. Requests for such content are refused.
        </li>
        <li>For YouTube, downloads are only offered for videos marked by their uploader with a Creative Commons licence, in line with YouTube&apos;s Terms of Service.</li>
        <li>We may refuse or limit any request, and may block automated or abusive use.</li>
      </ul>

      <h2>4. Fair use of the service</h2>
      <p>
        To keep UniConvert free and responsive for everyone, the processing server enforces file size limits, processing time limits and per-IP rate limits. Do not attempt to circumvent these
        limits, probe the server for vulnerabilities without permission, or upload malicious files.
      </p>

      <h2>5. Security reports</h2>
      <p>If you discover a security vulnerability, please report it privately as described in the project&apos;s SECURITY.md rather than disclosing it publicly.</p>

      <h2>6. Limitation of liability</h2>
      <p>
        To the maximum extent permitted by law, UniConvert and its contributors are not liable for any loss of data, profits or other damages arising from your use of the service. Always keep a
        copy of your original files.
      </p>

      <h2>7. Open-source licences</h2>
      <p>
        UniConvert is built on open-source software including pdf-lib, PDF.js, FFmpeg (via ffmpeg.wasm), Tesseract, SheetJS, LibreOffice, pdf2docx, PyMuPDF, pdfplumber and yt-dlp. Each is
        used under its own licence; see the project&apos;s README for details.
      </p>
    </Prose>
  );
}
