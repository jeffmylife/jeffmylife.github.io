import type { ReactNode } from "react";
import type { TocHeading } from "@/content/markdown";

interface ArticleLayoutProps {
  toc?: TocHeading[];
  header: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}

export function ArticleLayout({
  toc = [],
  header,
  children,
  footer,
}: ArticleLayoutProps) {
  return (
    <article className="mx-auto w-full max-w-[82rem] px-6 py-12 sm:py-16">
      <div className="article-grid">
        <div className="mb-10">{header}</div>
      </div>

      <div className="article-grid items-start">
        {toc.length >= 2 && (
          <aside className="margin-left no-print hidden lg:block lg:sticky lg:top-24 lg:pr-4">
            <div className="font-mono text-[10px] font-medium uppercase tracking-wider text-subtle">
              Contents
            </div>
            <nav aria-label="Table of contents" className="mt-3 space-y-1.5">
              {toc.map((heading) => (
                <a
                  key={heading.id}
                  href={`#${heading.id}`}
                  className={`block font-sans text-xs leading-snug text-muted transition-colors hover:text-ink ${
                    heading.depth === 3 ? "pl-3 text-subtle" : ""
                  }`}
                >
                  {heading.text}
                </a>
              ))}
            </nav>
          </aside>
        )}

        <div className="editorial-prose min-w-0">{children}</div>
      </div>

      {footer && (
        <div className="article-grid">
          <div>{footer}</div>
        </div>
      )}
    </article>
  );
}
