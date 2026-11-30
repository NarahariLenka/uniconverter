import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { CATEGORIES, TOOLS } from "@/lib/tools/registry";
import { Logo } from "@/components/site-header";

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-line bg-surface/50">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.4fr_repeat(4,1fr)]">
        <div className="space-y-4">
          <Logo />
          <p className="max-w-xs text-sm leading-relaxed text-muted">One Platform. Every File. Endless Possibilities. Most tools run entirely in your browser, so your files never leave your device.</p>
          <p className="flex items-center gap-2 text-[13px] text-ink-2">
            <ShieldCheck className="size-4 text-success" aria-hidden="true" /> No accounts · No tracking · No file storage
          </p>
        </div>
        {CATEGORIES.slice(0, 4).map((c) => (
          <div key={c.id}>
            <h2 className="text-[13px] font-semibold text-ink">
              <Link href={`/category/${c.id}`} className="hover:underline">
                {c.name}
              </Link>
            </h2>
            <ul className="mt-3 space-y-2">
              {TOOLS.filter((t) => t.category === c.id)
                .slice(0, 6)
                .map((t) => (
                  <li key={t.slug}>
                    <Link href={`/tools/${t.slug}`} className="text-[13px] text-muted transition-colors hover:text-ink">
                      {t.name}
                    </Link>
                  </li>
                ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-line">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-6 text-[12.5px] text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>© {new Date().getFullYear()} UniConvert. Open-source software.</p>
          <nav aria-label="Legal" className="flex flex-wrap gap-x-5 gap-y-2">
            <Link href="/tools" className="hover:text-ink">All tools</Link>
            <Link href="/category/download" className="hover:text-ink">Downloader</Link>
            <Link href="/privacy" className="hover:text-ink">Privacy</Link>
            <Link href="/terms" className="hover:text-ink">Terms</Link>
            <Link href="/about" className="hover:text-ink">How it works</Link>
            {process.env.NEXT_PUBLIC_SOURCE_URL && (
              <a href={process.env.NEXT_PUBLIC_SOURCE_URL} className="hover:text-ink" rel="noopener">
                Source code (AGPL-3.0)
              </a>
            )}
          </nav>
        </div>
      </div>
    </footer>
  );
}
