import type { Metadata } from "next";
import { ToolGrid } from "@/components/tool-grid";
import { TOOLS } from "@/lib/tools/registry";

export const metadata: Metadata = {
  title: "All Tools",
  description: `Browse all ${TOOLS.length} free UniConvert tools for PDFs, documents, images, audio, video and permitted media downloads.`,
  alternates: { canonical: "/tools" },
};

export default function ToolsPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 pb-8 pt-10 sm:px-6 sm:pt-14">
      <h1 className="text-4xl font-semibold tracking-tight text-ink sm:text-5xl">All tools</h1>
      <p className="mt-3 max-w-2xl text-[15px] text-muted">
        {TOOLS.length} tools. Search, filter by category, and star the ones you use most — favourites are saved on this device.
      </p>
      <div className="mt-10">
        <ToolGrid heading={false} />
      </div>
    </div>
  );
}
