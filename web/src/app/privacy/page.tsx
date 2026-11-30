import type { Metadata } from "next";
import Link from "next/link";
import { Prose } from "@/components/prose";
import { TOOLS } from "@/lib/tools/registry";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "How UniConvert handles your files and data: in-browser processing by default, immediate deletion on the server, no accounts and no tracking.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  const server = TOOLS.filter((t) => t.runtime === "server");
  return (
    <Prose title="Privacy Policy" updated="30 November 2026">
      <p>
        UniConvert is designed so that the private option is the default. This policy explains, in plain language, exactly what happens to your files and data. If anything here is unclear, the
        source code is the final word — the whole platform is open source.
      </p>

      <h2>1. Files processed in your browser</h2>
      <p>
        {TOOLS.length - server.length} of our {TOOLS.length} tools — including every PDF toolkit tool, all image tools, all audio and video tools, OCR and many document conversions — run entirely
        inside your web browser using JavaScript, WebAssembly and Web Workers. <strong>These files are never uploaded.</strong> They are read from your device into the browser tab&apos;s memory,
        processed, and the result is handed back to you. Closing the tab discards everything.
      </p>
      <p>
        Some in-browser tools download their processing engine on first use: the FFmpeg media engine and the Tesseract OCR engine and language data are fetched from the jsDelivr CDN. Only the
        engine code is downloaded — no information about your files is sent.
      </p>

      <h2>2. Files processed on our server</h2>
      <p>The following tools need software that cannot run in a browser, so the file is sent to our processing server:</p>
      <ul>
        {server.map((t) => (
          <li key={t.slug}>
            <Link href={`/tools/${t.slug}`}>{t.name}</Link>
          </li>
        ))}
      </ul>
      <p>For these tools:</p>
      <ul>
        <li>Files are transmitted over HTTPS.</li>
        <li>Each request is processed in its own randomly named temporary folder, isolated from other requests.</li>
        <li>The folder — your upload and the result — is deleted immediately after the result is sent to you, or after processing fails.</li>
        <li>A background cleaner deletes anything older than 15 minutes as a safety net (for example if your connection drops mid-download).</li>
        <li>File contents and file names are never logged, stored in a database, inspected by people, or used for training any model.</li>
      </ul>

      <h2>3. The video downloader</h2>
      <p>
        When you analyse a link, our server fetches that public page to read the media&apos;s title, duration and available formats. If you download, the server fetches the media, converts it if
        needed, streams it to you and deletes it. We do not keep a history of the links you submit. The server never uses accounts, cookies or credentials to access content.
      </p>

      <h2>4. Data we store on your device</h2>
      <p>
        Your list of favourite tools, your recently used tools and your theme preference are saved in your browser&apos;s local storage. They contain only tool names — never file names or
        contents — and never leave your device. You can clear them at any time from your browser settings.
      </p>

      <h2>5. Logs, cookies and analytics</h2>
      <ul>
        <li>We do not use advertising, analytics or tracking cookies, and we do not run third-party analytics scripts.</li>
        <li>
          Our hosting providers may keep short-lived technical logs (IP address, time, URL path, status code) for security and abuse prevention, as is standard for any website. The processing
          server keeps IP addresses in memory only for rate limiting.
        </li>
      </ul>

      <h2>6. Your rights</h2>
      <p>
        Because we do not keep your files or build profiles, there is generally no personal data for us to access, correct or delete. If you believe we hold data about you, contact us through
        the project repository and we will respond promptly.
      </p>

      <h2>7. Changes</h2>
      <p>If this policy changes, the date at the top of this page will change and the previous version remains available in the public source history.</p>
    </Prose>
  );
}
