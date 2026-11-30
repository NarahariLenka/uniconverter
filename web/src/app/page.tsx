import Link from "next/link";
import { ArrowRight, Cpu, Trash2, EyeOff, Zap, Layers, MonitorSmartphone, Cloud } from "lucide-react";
import { CATEGORIES, TOOLS } from "@/lib/tools/registry";
import { ToolGrid } from "@/components/tool-grid";
import { ToolIcon } from "@/components/tool-icon";
import { buttonClass } from "@/components/ui/button";
import { HeroSearch } from "@/components/hero-search";
import { SITE } from "@/lib/site";

const FORMATS = ["PDF", "DOCX", "XLSX", "PPTX", "JPG", "PNG", "WEBP", "HEIC", "MP4", "MP3", "WAV", "GIF", "CSV", "TXT", "HTML", "AAC"];

const faqs = [
  {
    q: "Are my files uploaded to a server?",
    a: "Most tools — the entire PDF toolkit, image tools, audio/video tools, OCR and many conversions — run completely inside your browser, so files never leave your device. A few conversions that need desktop-class software (Word/Excel/PowerPoint/HTML to PDF, PDF to Word/Excel) and the video downloader use our processing server. Those files are deleted immediately after the result is sent, and are never stored or logged.",
  },
  {
    q: "Is UniConvert free?",
    a: "Yes. There are no accounts, watermarks or paywalls. Limits exist only where they protect the service or your device, such as maximum file sizes.",
  },
  {
    q: "Why can't I download every YouTube video?",
    a: "We only offer downloads that are permitted. YouTube's terms forbid downloading except where the uploader has licensed a video for reuse, so we download YouTube videos only when they carry a Creative Commons licence and show official options otherwise. We never bypass logins, paywalls or DRM.",
  },
  {
    q: "What are the file size limits?",
    a: "In-browser tools are limited by your device's memory — typically hundreds of megabytes for PDFs and images and about 700 MB for media. Server-based conversions accept files up to the limit shown on each tool (50 MB by default).",
  },
];

export default function Home() {
  const popular = TOOLS.filter((t) => t.popular).slice(0, 8);
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "WebSite", name: SITE.name, url: SITE.url, description: SITE.description },
      {
        "@type": "FAQPage",
        mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
      },
    ],
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />

      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="grid-bg pointer-events-none absolute inset-0 -z-10" aria-hidden="true" />
        <div
          className="pointer-events-none absolute left-1/2 top-[-260px] -z-10 h-[520px] w-[900px] -translate-x-1/2 rounded-full opacity-60 blur-3xl dark:opacity-40"
          style={{ background: "radial-gradient(closest-side, color-mix(in oklab, var(--brand) 22%, transparent), transparent)" }}
          aria-hidden="true"
        />
        <div className="mx-auto max-w-7xl px-4 pb-16 pt-16 sm:px-6 sm:pt-24 lg:pb-24">
          <div className="mx-auto max-w-3xl text-center">
            <p className="mx-auto inline-flex animate-fade-up items-center gap-2 rounded-full border border-line bg-surface/70 px-3 py-1 text-[12.5px] font-medium text-ink-2 shadow-soft">
              <span className="size-1.5 rounded-full bg-success" aria-hidden="true" />
              {TOOLS.length} tools · {TOOLS.filter((t) => t.runtime === "browser").length} run fully on your device
            </p>
            <h1 className="mt-6 animate-fade-up text-[44px] font-semibold leading-[1.02] tracking-[-0.035em] text-ink [animation-delay:60ms] sm:text-6xl lg:text-7xl">
              Every file,{" "}
              <span className="font-display text-[1.08em] font-normal italic tracking-[-0.01em] text-brand">beautifully</span> handled.
            </h1>
            <p className="mx-auto mt-6 max-w-xl animate-fade-up text-[17px] leading-relaxed text-muted [animation-delay:120ms]">
              Convert, compress and edit PDFs, documents, images, audio and video — fast, free and private by design. No sign-up. No watermarks.
            </p>
            <div className="mx-auto mt-8 max-w-xl animate-fade-up [animation-delay:180ms]">
              <HeroSearch />
            </div>
            <div className="mt-5 flex animate-fade-up flex-wrap items-center justify-center gap-3 [animation-delay:240ms]">
              <Link href="/tools" className={buttonClass("primary", "lg")}>
                Explore all tools <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
              <Link href="/tools/merge-pdf" className={buttonClass("secondary", "lg")}>
                Merge PDFs
              </Link>
            </div>
          </div>

          {/* Format ribbon */}
          <div className="relative mx-auto mt-16 max-w-5xl overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_12%,#000_88%,transparent)]" aria-hidden="true">
            <div className="flex w-max animate-marquee gap-3">
              {[...FORMATS, ...FORMATS].map((f, i) => (
                <span key={i} className="rounded-xl border border-line bg-surface px-4 py-2 font-mono text-[13px] font-medium text-ink-2 shadow-soft">
                  .{f.toLowerCase()}
                </span>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Popular */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6" aria-labelledby="popular-heading">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 id="popular-heading" className="text-2xl font-semibold tracking-tight text-ink">Popular right now</h2>
            <p className="mt-1 text-sm text-muted">The tools people reach for most.</p>
          </div>
          <Link href="/tools" className="hidden items-center gap-1 text-sm font-medium text-ink-2 hover:text-ink sm:flex">
            View all <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>
        <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {popular.map((t) => (
            <li key={t.slug}>
              <Link
                href={`/tools/${t.slug}`}
                className="group flex items-center gap-4 rounded-2xl border border-line bg-surface p-4 shadow-soft transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:border-line-strong hover:shadow-lift"
              >
                <ToolIcon name={t.icon} category={t.category} />
                <span className="min-w-0">
                  <span className="block text-[14.5px] font-semibold text-ink">{t.name}</span>
                  <span className="block truncate text-[12.5px] text-muted">{t.short}</span>
                </span>
                <ArrowRight className="ml-auto size-4 shrink-0 text-muted opacity-0 transition-[opacity,transform] group-hover:translate-x-0.5 group-hover:opacity-100" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {/* Categories */}
      <section className="mx-auto mt-20 max-w-7xl px-4 sm:px-6" aria-labelledby="cat-heading">
        <h2 id="cat-heading" className="sr-only">Categories</h2>
        <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-5">
          {CATEGORIES.map((c, i) => {
            const tools = TOOLS.filter((t) => t.category === c.id);
            return (
              <li key={c.id} className={i < 2 ? "lg:col-span-1" : ""}>
                <Link href={`/category/${c.id}`} className="group flex h-full flex-col rounded-3xl border border-line bg-surface p-6 shadow-soft transition-[border-color,box-shadow] hover:border-line-strong hover:shadow-lift">
                  <div className="flex -space-x-2">
                    {tools.slice(0, 3).map((t) => (
                      <ToolIcon key={t.slug} name={t.icon} category={t.category} size="sm" className="ring-2 ring-surface" />
                    ))}
                  </div>
                  <h3 className="mt-5 text-lg font-semibold tracking-tight text-ink">{c.name}</h3>
                  <p className="mt-1 flex-1 text-[13.5px] leading-relaxed text-muted">{c.blurb}</p>
                  <p className={`mt-5 flex items-center gap-1 text-[13px] font-medium ${c.accent}`}>
                    {tools.length} tools <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                  </p>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      {/* Privacy architecture */}
      <section className="mx-auto mt-24 max-w-7xl px-4 sm:px-6" aria-labelledby="privacy-heading">
        <div className="overflow-hidden rounded-[28px] border border-line bg-ink text-bg">
          <div className="grid gap-10 p-8 sm:p-12 lg:grid-cols-[1fr_1.3fr] lg:p-16">
            <div>
              <p className="text-[12.5px] font-semibold uppercase tracking-[0.14em] text-bg/60">Private by architecture</p>
              <h2 id="privacy-heading" className="mt-3 text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
                Your files stay <span className="font-display font-normal italic">yours</span>.
              </h2>
              <p className="mt-4 max-w-md text-[15px] leading-relaxed text-bg/70">
                We built UniConvert so the safest option is the default. When a browser can do the job, it does — and nothing is uploaded at all.
              </p>
              <Link href="/privacy" className="mt-6 inline-flex items-center gap-1.5 text-sm font-medium text-bg underline-offset-4 hover:underline">
                Read the privacy policy <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </div>
            <ul className="grid gap-px overflow-hidden rounded-2xl bg-bg/10 sm:grid-cols-2">
              {[
                { icon: Cpu, t: "On-device processing", d: "PDF, image, audio, video and OCR tools run in your browser with WebAssembly and Web Workers." },
                { icon: Trash2, t: "Instant deletion", d: "Server conversions use isolated temp folders that are wiped the moment your result is delivered." },
                { icon: EyeOff, t: "No tracking", d: "No accounts, no ads, no analytics cookies. Favourites live only in your browser." },
                { icon: Zap, t: "Fast by default", d: "No upload wait for in-browser tools — big files start processing immediately." },
              ].map(({ icon: Icon, t, d }) => (
                <li key={t} className="bg-ink p-6">
                  <Icon className="size-5 text-brand" aria-hidden="true" />
                  <p className="mt-3 font-medium">{t}</p>
                  <p className="mt-1 text-[13.5px] leading-relaxed text-bg/65">{d}</p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* All tools */}
      <div id="tools" className="mx-auto mt-24 max-w-7xl px-4 sm:px-6">
        <ToolGrid />
      </div>

      {/* How processing works */}
      <section className="mx-auto mt-24 max-w-7xl px-4 sm:px-6" aria-labelledby="where-heading">
        <h2 id="where-heading" className="text-2xl font-semibold tracking-tight text-ink">Where each tool runs</h2>
        <p className="mt-1 max-w-2xl text-sm text-muted">Every tool page tells you exactly where your file is processed, before you add it.</p>
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          <div className="rounded-2xl border border-line bg-surface p-6">
            <MonitorSmartphone className="size-5 text-success" aria-hidden="true" />
            <p className="mt-3 font-semibold text-ink">In your browser</p>
            <p className="mt-1 text-[13.5px] leading-relaxed text-muted">{TOOLS.filter((t) => t.runtime === "browser").length} tools. Files never leave your device. Works offline once loaded.</p>
          </div>
          <div className="rounded-2xl border border-line bg-surface p-6">
            <Cloud className="size-5 text-sky-500" aria-hidden="true" />
            <p className="mt-3 font-semibold text-ink">On our processing server</p>
            <p className="mt-1 text-[13.5px] leading-relaxed text-muted">{TOOLS.filter((t) => t.runtime === "server").length} tools that need LibreOffice, PDF layout analysis or media extraction. Deleted immediately after.</p>
          </div>
          <div className="rounded-2xl border border-line bg-surface p-6">
            <Layers className="size-5 text-violet-500" aria-hidden="true" />
            <p className="mt-3 font-semibold text-ink">Open source, self-hostable</p>
            <p className="mt-1 text-[13.5px] leading-relaxed text-muted">Run the whole platform yourself with one Docker command.</p>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="mx-auto mt-24 max-w-3xl px-4 sm:px-6" aria-labelledby="faq-heading">
        <h2 id="faq-heading" className="text-center text-2xl font-semibold tracking-tight text-ink">Questions, answered</h2>
        <div className="mt-8 divide-y divide-line rounded-2xl border border-line bg-surface">
          {faqs.map((f) => (
            <details key={f.q} className="group p-5 [&_summary::-webkit-details-marker]:hidden">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium text-ink">
                {f.q}
                <span className="text-xl leading-none text-muted transition-transform group-open:rotate-45" aria-hidden="true">+</span>
              </summary>
              <p className="mt-3 text-[14px] leading-relaxed text-muted">{f.a}</p>
            </details>
          ))}
        </div>
      </section>
    </>
  );
}
