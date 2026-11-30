import Link from "next/link";
import { FileQuestion } from "lucide-react";
import { buttonClass } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center px-4 py-24 text-center">
      <span className="flex size-16 items-center justify-center rounded-3xl bg-surface-2 text-muted">
        <FileQuestion className="size-8" aria-hidden="true" />
      </span>
      <h1 className="mt-6 text-3xl font-semibold tracking-tight text-ink">This page doesn&apos;t exist</h1>
      <p className="mt-2 text-muted">The link may be broken, or the tool may have moved. Every tool is listed on the tools page.</p>
      <div className="mt-8 flex gap-3">
        <Link href="/tools" className={buttonClass("primary", "md")}>
          Browse all tools
        </Link>
        <Link href="/" className={buttonClass("secondary", "md")}>
          Go home
        </Link>
      </div>
    </div>
  );
}
