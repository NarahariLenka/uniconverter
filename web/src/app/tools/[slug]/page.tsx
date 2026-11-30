import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight, MonitorSmartphone, Cloud, Info } from "lucide-react";
import { TOOLS, getTool, getCategory, relatedTools } from "@/lib/tools/registry";
import { ToolIcon } from "@/components/tool-icon";
import { ToolRunner, FavouriteButton } from "@/components/tool-runner";
import { Badge } from "@/components/ui/misc";
import { SITE } from "@/lib/site";

export const dynamicParams = false;

export function generateStaticParams() {
  return TOOLS.map((t) => ({ slug: t.slug }));
}

export async function generateMetadata({ params }: PageProps<"/tools/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const tool = getTool(slug);
  if (!tool) return {};
  const title = `${tool.name} — Free Online ${tool.runtime === "browser" ? "& Private" : "Converter"}`;
  return {
    title,
    description: tool.description,
    keywords: [tool.name, ...tool.keywords],
    alternates: { canonical: `/tools/${tool.slug}` },
    openGraph: { title: `${tool.name} · ${SITE.name}`, description: tool.description, url: `/tools/${tool.slug}`, type: "website" },
    twitter: { card: "summary_large_image", title: `${tool.name} · ${SITE.name}`, description: tool.description },
  };
}

export default async function ToolPage({ params }: PageProps<"/tools/[slug]">) {
  const { slug } = await params;
  const tool = getTool(slug);
  if (!tool) notFound();
  const cat = getCategory(tool.category);
  const related = relatedTools(tool);

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebApplication",
        name: `${tool.name} — ${SITE.name}`,
        url: `${SITE.url}/tools/${tool.slug}`,
        description: tool.description,
        applicationCategory: "UtilitiesApplication",
        operatingSystem: "Any (web browser)",
        offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
        isAccessibleForFree: true,
      },
      {
        "@type": "HowTo",
        name: `How to use ${tool.name}`,
        step: tool.steps.map((s, i) => ({ "@type": "HowToStep", position: i + 1, text: s })),
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: SITE.url },
          { "@type": "ListItem", position: 2, name: cat.name, item: `${SITE.url}/category/${cat.id}` },
          { "@type": "ListItem", position: 3, name: tool.name, item: `${SITE.url}/tools/${tool.slug}` },
        ],
      },
    ],
  };

  return (
    <div className="mx-auto max-w-6xl px-4 pb-8 pt-8 sm:px-6 sm:pt-10">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <nav aria-label="Breadcrumb" className="mb-6">
        <ol className="flex flex-wrap items-center gap-1 text-[13px] text-muted">
          <li>
            <Link href="/" className="hover:text-ink">
              Home
            </Link>
          </li>
          <ChevronRight className="size-3.5" aria-hidden="true" />
          <li>
            <Link href={`/category/${cat.id}`} className="hover:text-ink">
              {cat.name}
            </Link>
          </li>
          <ChevronRight className="size-3.5" aria-hidden="true" />
          <li aria-current="page" className="text-ink-2">
            {tool.name}
          </li>
        </ol>
      </nav>

      <header className="mb-8 flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-4">
          <ToolIcon name={tool.icon} category={tool.category} size="lg" />
          <div>
            <h1 className="text-3xl font-semibold tracking-tight text-ink sm:text-4xl">{tool.name}</h1>
            <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-muted">{tool.description}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {tool.runtime === "browser" ? (
                <Badge tone="success">
                  <MonitorSmartphone className="size-3" aria-hidden="true" /> Runs in your browser — files never uploaded
                </Badge>
              ) : (
                <Badge tone="neutral">
                  <Cloud className="size-3" aria-hidden="true" /> Secure server processing — deleted immediately
                </Badge>
              )}
              <Badge>{tool.accepts}</Badge>
            </div>
          </div>
        </div>
        <FavouriteButton slug={tool.slug} name={tool.name} />
      </header>

      <ToolRunner slug={tool.slug} category={tool.category} />

      <div className="mt-16 grid gap-6 md:grid-cols-2">
        <section aria-labelledby="how-heading" className="rounded-3xl border border-line bg-surface p-6">
          <h2 id="how-heading" className="font-semibold text-ink">
            How to use {tool.name}
          </h2>
          <ol className="mt-4 space-y-3">
            {tool.steps.map((s, i) => (
              <li key={i} className="flex gap-3 text-[14px] text-ink-2">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-surface-2 text-[12px] font-semibold text-ink tabular-nums">{i + 1}</span>
                <span className="pt-0.5">{s}</span>
              </li>
            ))}
          </ol>
        </section>
        <section aria-labelledby="limits-heading" className="rounded-3xl border border-line bg-surface p-6">
          <h2 id="limits-heading" className="flex items-center gap-2 font-semibold text-ink">
            <Info className="size-4 text-muted" aria-hidden="true" /> Good to know
          </h2>
          <ul className="mt-4 space-y-2.5 text-[14px] leading-relaxed text-ink-2">
            {tool.runtime === "browser" ? (
              <li>Your files are processed locally by your browser and are never sent to a server.</li>
            ) : (
              <li>Your file is sent over HTTPS to the processing server, converted in an isolated temporary folder and deleted as soon as the result is returned. Nothing is stored or logged.</li>
            )}
            {tool.limitations.map((l) => (
              <li key={l} className="flex gap-2">
                <span className="mt-2 size-1 shrink-0 rounded-full bg-muted" aria-hidden="true" />
                {l}
              </li>
            ))}
          </ul>
        </section>
      </div>

      {related.length > 0 && (
        <section aria-labelledby="related-heading" className="mt-12">
          <h2 id="related-heading" className="text-lg font-semibold text-ink">
            More {cat.name.toLowerCase()} tools
          </h2>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {related.map((t) => (
              <li key={t.slug}>
                <Link href={`/tools/${t.slug}`} className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-4 transition-colors hover:border-line-strong">
                  <ToolIcon name={t.icon} category={t.category} size="sm" />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-ink">{t.name}</span>
                    <span className="block truncate text-[12px] text-muted">{t.short}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
