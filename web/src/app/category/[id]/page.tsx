import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CATEGORIES, TOOLS, type CategoryId } from "@/lib/tools/registry";
import { ToolDirectory } from "@/components/tool-grid";

export const dynamicParams = false;

export function generateStaticParams() {
  return CATEGORIES.map((c) => ({ id: c.id }));
}

export async function generateMetadata({ params }: PageProps<"/category/[id]">): Promise<Metadata> {
  const { id } = await params;
  const c = CATEGORIES.find((x) => x.id === id);
  if (!c) return {};
  const names = TOOLS.filter((t) => t.category === c.id)
    .slice(0, 5)
    .map((t) => t.name)
    .join(", ");
  return {
    title: `${c.name} tools`,
    description: `${c.blurb} Includes ${names}.`,
    alternates: { canonical: `/category/${c.id}` },
  };
}

export default async function CategoryPage({ params }: PageProps<"/category/[id]">) {
  const { id } = await params;
  const c = CATEGORIES.find((x) => x.id === id);
  if (!c) notFound();
  const count = TOOLS.filter((t) => t.category === c.id).length;
  return (
    <div className="mx-auto max-w-6xl px-4 pb-6 pt-8 sm:px-6 sm:pt-10">
      <nav aria-label="Breadcrumb" className="mb-3 text-sm text-muted">
        <Link href="/tools" className="hover:text-ink">
          All tools
        </Link>{" "}
        / <span className="text-ink-2">{c.name}</span>
      </nav>
      <h1 className="text-[1.75rem] font-semibold tracking-tight text-ink sm:text-3xl">{c.name}</h1>
      <p className="mt-2 max-w-2xl text-ink-2">
        {c.blurb} {count} tools.
      </p>
      <div className="mt-6">
        <ToolDirectory key={c.id} initialFilter={c.id as CategoryId} />
      </div>
    </div>
  );
}
