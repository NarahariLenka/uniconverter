import Link from "next/link";
import { buttonClass } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl px-4 py-20 sm:px-6">
      <p className="text-sm text-muted">Error 404</p>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight text-ink">This page doesn&apos;t exist</h1>
      <p className="mt-2 text-ink-2">The link may be broken, or the page may have moved. Every tool is listed on the tools page.</p>
      <div className="mt-6 flex gap-2.5">
        <Link href="/tools" className={buttonClass("primary", "md")}>
          All tools
        </Link>
        <Link href="/" className={buttonClass("secondary", "md")}>
          Home
        </Link>
      </div>
    </div>
  );
}
