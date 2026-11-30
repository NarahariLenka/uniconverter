import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { TOOLS, getTool, getCategory, relatedTools } from "@/lib/tools/registry";
import { ToolRunner, FavouriteButton } from "@/components/tool-runner";
import { SITE } from "@/lib/site";

export const dynamicParams = false;

export function generateStaticParams() {
  return TOOLS.map((t) => ({ slug: t.slug }));
}

export async function generateMetadata({ params }: PageProps<"/tools/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const tool = getTool(slug);
  if (!tool) return {};
  return {
    title: `${tool.name} online`,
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
        name: `${tool.name} (${SITE.name})`,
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
    <div className="mx-auto max-w-6xl px-4 pb-6 pt-6 sm:px-6 sm:pt-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <nav aria-label="Breadcrumb" className="mb-4">
        <ol className="flex flex-wrap items-center gap-1.5 text-sm text-muted">
          <li>
            <Link href="/" className="hover:text-ink">
              Home
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li>
            <Link href={`/category/${cat.id}`} className="hover:text-ink">
              {cat.name}
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li aria-current="page" className="text-ink-2">
            {tool.name}
          </li>
        </ol>
      </nav>

      <header className="mb-6 flex flex-col gap-4 border-b border-line pb-6 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-[1.75rem] font-semibold tracking-tight text-ink sm:text-3xl">{tool.name}</h1>
          <p className="mt-2 max-w-2xl text-ink-2">{tool.description}</p>
          <p className="mt-3 text-sm text-muted">
            {tool.runtime === "browser" ? "Runs in your browser. Files are not uploaded." : "Processed on our server. Files are deleted after processing."}{" "}
            <span className="whitespace-nowrap">Accepts: {tool.accepts}.</span>
          </p>
        </div>
        <FavouriteButton slug={tool.slug} name={tool.name} />
      </header>

      <ToolRunner slug={tool.slug} category={tool.category} />

      <div className="mt-14 grid gap-10 border-t border-line pt-8 md:grid-cols-2">
        <section aria-labelledby="how-heading">
          <h2 id="how-heading" className="text-base font-semibold text-ink">
            How to use it
          </h2>
          <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-[15px] text-ink-2 marker:text-muted">
            {tool.steps.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ol>
        </section>
        <section aria-labelledby="limits-heading">
          <h2 id="limits-heading" className="text-base font-semibold text-ink">
            Limitations and notes
          </h2>
          <ul className="mt-3 list-disc space-y-1.5 pl-5 text-[15px] leading-relaxed text-ink-2 marker:text-muted">
            {tool.runtime === "browser" ? (
              <li>Your files are processed by your browser and are not sent to a server.</li>
            ) : (
              <li>Your file is sent over HTTPS to our server, converted in a temporary folder and deleted once the result has been returned. Files are not stored or logged.</li>
            )}
            {tool.limitations.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </section>
      </div>

      {related.length > 0 && (
        <section aria-labelledby="related-heading" className="mt-10 border-t border-line pt-8">
          <h2 id="related-heading" className="text-base font-semibold text-ink">
            Other {cat.name.toLowerCase()} tools
          </h2>
          <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-[15px]">
            {related.map((t) => (
              <li key={t.slug}>
                <Link href={`/tools/${t.slug}`} className="text-ink-2 underline decoration-line-strong hover:text-ink hover:decoration-current">
                  {t.name}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
