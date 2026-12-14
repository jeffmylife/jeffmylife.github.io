import Link from "next/link";
import { SITE } from "@/content/site";

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-rule">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-6 py-10 sm:flex-row sm:items-center sm:justify-between">
        <div className="font-mono text-xs text-subtle">
          © 2026 {SITE.name} · {SITE.location}
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 font-mono text-xs text-muted">
          {SITE.links.map((link) => (
            <a
              key={link.label}
              href={link.href}
              target="_blank"
              rel="noopener noreferrer"
              className="transition-colors hover:text-ink"
            >
              {link.label}
            </a>
          ))}
          <span className="text-rule-strong" aria-hidden="true">
            ·
          </span>
          <a href="/feed.xml" className="transition-colors hover:text-ink">
            RSS
          </a>
          <a href="/llms.txt" className="transition-colors hover:text-ink">
            llms.txt
          </a>
          <Link
            href="/specimen"
            className="transition-colors hover:text-ink"
          >
            Specimen
          </Link>
        </div>
      </div>
    </footer>
  );
}
