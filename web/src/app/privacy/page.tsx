import type { Metadata } from "next";
import Link from "next/link";
import { Prose } from "@/components/prose";
import { TOOLS } from "@/lib/tools/registry";

export const metadata: Metadata = {
  title: "Privacy policy",
  description: "How UniConvert handles files and data: which tools run in your browser, what the server does with uploads, how long anything is kept and which services are involved.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  const server = TOOLS.filter((t) => t.runtime === "server");
  const browserCount = TOOLS.length - server.length;
  return (
    <Prose title="Privacy policy" updated="1 December 2026">
      <p>
        This page explains what happens to your files and data when you use UniConvert. The project is open source, so you can also check the behaviour described here in the
        source code.
      </p>

      <h2>1. Tools that run in your browser</h2>
      <p>
        {browserCount} of the {TOOLS.length} tools, including the whole PDF toolkit, the image tools, the audio and video tools, OCR and most document conversions, run inside
        your web browser. <strong>Files used with these tools are not uploaded.</strong> They are read into the browser tab&apos;s memory, processed there and returned to you.
        Closing the tab discards them.
      </p>
      <p>
        Some of these tools download their processing engine the first time you use them: the FFmpeg media engine (from jsDelivr, with unpkg as a fallback) and the Tesseract
        OCR engine and language data (from jsDelivr). These requests fetch program code only. They contain no information about your files, although the CDN operators can see
        your IP address, as with any web request.
      </p>

      <h2>2. Tools that use our server</h2>
      <p>These tools need software that cannot run in a browser, so the file is sent to our processing server:</p>
      <ul>
        {server.map((t) => (
          <li key={t.slug}>
            <Link href={`/tools/${t.slug}`}>{t.name}</Link>
          </li>
        ))}
      </ul>
      <p>For these tools:</p>
      <ul>
        <li>Files are sent over HTTPS to a server hosted by Render in its Singapore region. Render uses Cloudflare in front of its services.</li>
        <li>Each request is processed in its own temporary folder with a random name.</li>
        <li>The folder, containing your upload and the result, is deleted as soon as the result has been sent to you, or when processing fails.</li>
        <li>A clean-up task deletes anything older than 15 minutes, in case a download is interrupted. Everything temporary is also deleted when the server restarts.</li>
        <li>File contents and file names are not stored, logged, inspected by people or used to train any model.</li>
        <li>
          If a conversion fails, the server records the converter&apos;s exit status and the last lines of its error output so the problem can be fixed. This record does not
          include your file, its name or its contents.
        </li>
      </ul>

      <h2>3. The video downloader</h2>
      <p>
        When you analyse a link, the server requests that public page to read the media&apos;s title, duration, licence and available formats. If you then download, the server
        fetches the media, converts it if needed, sends it to you and deletes it. A submitted link is kept in the server&apos;s memory only while its download job exists (15
        minutes at most) and is never written to a database or log. The server never uses accounts, cookies or passwords to access content.
      </p>

      <h2>4. Data stored in your browser</h2>
      <p>
        Your favourite tools, recently used tools and theme preference are saved in your browser&apos;s local storage. They contain only the names of tools, never file names or
        contents, and they are not sent anywhere. You can remove them at any time by clearing this site&apos;s data in your browser.
      </p>

      <h2>5. Logs, cookies and analytics</h2>
      <ul>
        <li>UniConvert does not use advertising, analytics or tracking cookies, and does not load third-party analytics scripts.</li>
        <li>
          The website is hosted by Vercel and the server by Render. Like any web host, they keep short-lived technical request logs (such as IP address, time, requested path and
          status code) for security and operations. These logs never contain uploaded files.
        </li>
        <li>The processing server keeps IP addresses in memory only, to apply rate limits and per-visitor job limits. They are never written to disk and are lost whenever the server restarts.</li>
      </ul>

      <h2>6. Your rights</h2>
      <p>
        UniConvert does not keep your files or build profiles, so there is normally no personal data for us to access, correct or delete. If you believe we hold data about
        you, open an issue in the project&apos;s repository and we will respond.
      </p>

      <h2>7. Changes to this policy</h2>
      <p>If this policy changes, the date at the top of the page changes too. Earlier versions remain visible in the repository history.</p>
    </Prose>
  );
}
