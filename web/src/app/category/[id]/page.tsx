import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CATEGORIES, TOOLS, type CategoryId } from "@/lib/tools/registry";
import { ToolGrid } from "@/components/tool-grid";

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
    title: `${c.name} — Free Online Tools`,
    description: `${c.blurb} Free tools including ${names}.`,
    alternates: { canonical: `/category/${c.id}` },
  };
}

export default async function CategoryPage({ params }: PageProps<"/category/[id]">) {
  const { id } = await params;
  const c = CATEGORIES.find((x) => x.id === id);
  if (!c) notFound();
  return (
    <div className="mx-auto max-w-7xl px-4 pb-8 pt-10 sm:px-6 sm:pt-14">
      <p className={`text-[13px] font-semibold uppercase tracking-[0.14em] ${c.accent}`}>Category</p>
      <h1 className="mt-2 text-4xl font-semibold tracking-tight text-ink sm:text-5xl">{c.name}</h1>
      <p className="mt-3 max-w-2xl text-[15px] text-muted">{c.blurb}</p>
      <div className="mt-10">
        <ToolGrid key={c.id} initialCategory={c.id as CategoryId} heading={false} showRecents={false} />
      </div>
    </div>
  );
}
