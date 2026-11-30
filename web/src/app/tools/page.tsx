import type { Metadata } from "next";
import { ToolDirectory, RecentTools } from "@/components/tool-grid";
import { TOOLS } from "@/lib/tools/registry";

export const metadata: Metadata = {
  title: "All tools",
  description: `All ${TOOLS.length} UniConvert tools for PDFs, documents, images, audio, video and permitted media downloads.`,
  alternates: { canonical: "/tools" },
};

export default function ToolsPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 pb-6 pt-8 sm:px-6 sm:pt-10">
      <h1 className="text-[1.75rem] font-semibold tracking-tight text-ink sm:text-3xl">All tools</h1>
      <p className="mt-2 max-w-2xl text-ink-2">
        {TOOLS.length} tools, grouped by category. Use the search in the header to jump to a tool, and select the star to add it to your favourites in this browser.
      </p>
      <div className="mt-5">
        <RecentTools />
      </div>
      <div className="mt-6">
        <ToolDirectory />
      </div>
    </div>
  );
}
