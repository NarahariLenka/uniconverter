import Link from "next/link";
import { TOOLS } from "@/lib/tools/registry";
import { ToolDirectory, RecentTools } from "@/components/tool-grid";
import { FavouriteTools, PopularTools } from "@/components/home-sections";
import { buttonClass } from "@/components/ui/button";
import { SITE } from "@/lib/site";

const FORMATS = ["PDF", "DOCX", "XLSX", "PPTX", "CSV", "TXT", "HTML", "JPG", "PNG", "WebP", "HEIC", "MP4", "MOV", "WebM", "MP3", "WAV", "AAC", "FLAC", "GIF"];

const browserCount = TOOLS.filter((t) => t.runtime === "browser").length;
const serverTools = TOOLS.filter((t) => t.runtime === "server");

const faqs = [
  {
    q: "Are my files uploaded?",
    a: `It depends on the tool. ${browserCount} tools process files inside your browser and never upload them. The other ${serverTools.length} (${serverTools
      .map((t) => t.name)
      .join(", ")}) send the file to our server over HTTPS. The server works on each file in its own temporary folder and deletes it as soon as the result has been sent, or after 15 minutes at the latest.`,
  },
  {
    q: "Does it cost anything?",
    a: "No. There is no account, subscription or watermark. The server runs on a free hosting plan, so server tools have a smaller file size limit, process one job at a time and can take about a minute to respond after a quiet period.",
  },
  {
    q: "Why can't I download some YouTube videos?",
    a: "YouTube's terms only allow downloads where YouTube offers them or where the uploader has licensed the video for reuse. The downloader therefore accepts YouTube videos published under a Creative Commons licence and links to YouTube's own options for everything else. It never uses accounts or bypasses paywalls, private videos or DRM.",
  },
  {
    q: "How large can files be?",
    a: "Browser tools are limited by your device's memory: usually a few hundred megabytes for PDFs and images, and about 700 MB for audio and video. Server tools show their current limit next to the upload area.",
  },
];

export default function Home() {
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "WebSite", name: SITE.name, url: SITE.url, description: SITE.description },
      { "@type": "FAQPage", mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) },
    ],
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />

      <section className="border-b border-line">
        <div className="mx-auto max-w-6xl px-4 pb-10 pt-10 sm:px-6 sm:pb-12 sm:pt-14">
          <h1 className="max-w-3xl text-[2rem] font-semibold leading-tight tracking-tight text-ink [text-wrap:balance] sm:text-[2.6rem]">Every file, beautifully handled.</h1>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-ink-2 sm:text-[17px]">
            Convert, compress and edit PDFs, documents, images, audio and video. {browserCount} of the {TOOLS.length} tools run in your browser, so those files are never
            uploaded. The other {serverTools.length} use our server, which deletes files after processing.
          </p>
          <div className="mt-6 flex flex-wrap gap-2.5">
            <Link href="/tools" className={buttonClass("primary", "md")}>
              Explore all tools
            </Link>
            <Link href="/tools/merge-pdf" className={buttonClass("secondary", "md")}>
              Merge PDF
            </Link>
          </div>
          <p className="mt-6 max-w-3xl text-sm leading-relaxed text-muted">
            <span className="text-ink-2">Formats:</span> {FORMATS.join(", ")} and more.
          </p>
        </div>
      </section>

      <div className="mx-auto max-w-6xl space-y-12 px-4 py-10 sm:px-6">
        <RecentTools />
        <FavouriteTools />
        <PopularTools />

        <section aria-labelledby="all-tools">
          <h2 id="all-tools" className="mb-5 text-xl font-semibold tracking-tight text-ink">
            All tools
          </h2>
          <ToolDirectory showFilters={false} level={3} />
        </section>

        <section aria-labelledby="where-heading" className="border-t border-line pt-10">
          <h2 id="where-heading" className="text-xl font-semibold tracking-tight text-ink">
            Where your files are processed
          </h2>
          <dl className="mt-5 grid gap-x-10 gap-y-6 md:grid-cols-2">
            <div>
              <dt className="font-medium text-ink">In your browser ({browserCount} tools)</dt>
              <dd className="mt-1.5 text-[15px] leading-relaxed text-ink-2">
                The PDF toolkit, image tools, audio and video tools, OCR and most conversions run on your device using WebAssembly. Files are read into the open tab and
                never sent anywhere. The PDF, OCR and media engines are downloaded once from public CDNs; no file data is sent with those requests.
              </dd>
            </div>
            <div>
              <dt className="font-medium text-ink">On our server ({serverTools.length} tools)</dt>
              <dd className="mt-1.5 text-[15px] leading-relaxed text-ink-2">
                Office and HTML to PDF, PDF to Word and Excel, and the video downloader need software that does not run in a browser. Files are sent over HTTPS, handled in a
                temporary folder and deleted when the result has been delivered. Each of these tools is labelled &ldquo;Processed on our server&rdquo;.
              </dd>
            </div>
          </dl>
          <p className="mt-5 text-sm text-muted">
            Details are in the{" "}
            <Link href="/privacy" className="text-ink-2 underline hover:text-ink">
              privacy policy
            </Link>{" "}
            and{" "}
            <Link href="/about" className="text-ink-2 underline hover:text-ink">
              how UniConvert works
            </Link>
            .
          </p>
        </section>

        <section aria-labelledby="faq-heading" className="border-t border-line pt-10">
          <h2 id="faq-heading" className="text-xl font-semibold tracking-tight text-ink">
            Questions
          </h2>
          <div className="mt-4 max-w-3xl divide-y divide-line border-y border-line">
            {faqs.map((f) => (
              <details key={f.q} className="group py-4 [&_summary::-webkit-details-marker]:hidden">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium text-ink">
                  {f.q}
                  <span className="text-lg leading-none text-muted group-open:hidden" aria-hidden="true">
                    +
                  </span>
                  <span className="hidden text-lg leading-none text-muted group-open:inline" aria-hidden="true">
                    &minus;
                  </span>
                </summary>
                <p className="mt-2.5 text-[15px] leading-relaxed text-ink-2">{f.a}</p>
              </details>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}
