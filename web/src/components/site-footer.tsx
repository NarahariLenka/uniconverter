import Link from "next/link";
import { CATEGORIES, TOOLS } from "@/lib/tools/registry";
import { Logo } from "@/components/site-header";
import { CurrentYear } from "@/components/current-year";

export function SiteFooter() {
  return (
    <footer className="mt-16 border-t border-line">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-[1.3fr_repeat(4,1fr)]">
        <div className="space-y-3">
          <Logo />
          <p className="max-w-xs text-sm leading-relaxed text-muted">
            File tools for PDFs, documents, images, audio and video. No account needed. Open source under the AGPL-3.0 licence.
          </p>
        </div>
        {CATEGORIES.slice(0, 4).map((c) => (
          <div key={c.id}>
            <h2 className="text-sm font-medium text-ink">
              <Link href={`/category/${c.id}`} className="hover:underline">
                {c.name}
              </Link>
            </h2>
            <ul className="mt-2.5 space-y-1.5">
              {TOOLS.filter((t) => t.category === c.id)
                .slice(0, 6)
                .map((t) => (
                  <li key={t.slug}>
                    <Link href={`/tools/${t.slug}`} className="text-sm text-muted hover:text-ink">
                      {t.name}
                    </Link>
                  </li>
                ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-5 text-sm text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>
            © <CurrentYear fallback={new Date().getFullYear()} /> UniConvert
          </p>
          <nav aria-label="Site" className="flex flex-wrap gap-x-5 gap-y-2">
            <Link href="/tools" className="hover:text-ink">
              All tools
            </Link>
            <Link href="/tools/video-downloader" className="hover:text-ink">
              Video downloader
            </Link>
            <Link href="/about" className="hover:text-ink">
              How it works
            </Link>
            <Link href="/privacy" className="hover:text-ink">
              Privacy policy
            </Link>
            <Link href="/terms" className="hover:text-ink">
              Terms of use
            </Link>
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
