import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowUpRight, FileText } from "lucide-react";
import {
  formatShortDate,
  getAllResearch,
  getCatalogMap,
  getResearchBySlug,
  resolveAsset,
  resolveRelated,
} from "@/content/loader";
import { compileMarkdown } from "@/content/markdown";
import { SITE } from "@/content/site";
import { ArticleLayout } from "@/components/editorial/ArticleLayout";
import { InlineMath, stripMathDelimiters } from "@/components/editorial/InlineMath";
import { RelatedWorks } from "@/components/editorial/Primitives";
import { CitePopover } from "@/components/ui/CitePopover";
import { CopyButton } from "@/components/ui/CopyButton";

export function generateStaticParams() {
  return getAllResearch().map((paper) => ({ slug: paper.slug }));
}

export async function generateMetadata({
  params,
}: PageProps<"/research/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const paper = getResearchBySlug(slug);
  if (!paper) return { title: "Not Found" };

  const pdfHref =
    paper.pdfUrl ?? (paper.pdfAsset ? resolveAsset(paper.pdfAsset)?.url : undefined);

  const other: Record<string, string | string[]> = {
    citation_title: paper.title,
    citation_author: paper.authors,
    citation_publication_date: paper.date.replace(/-/g, "/"),
  };
  if (pdfHref) {
    other.citation_pdf_url = pdfHref.startsWith("http")
      ? pdfHref
      : `${SITE.url}${pdfHref}`;
  }

  const plainSummary = stripMathDelimiters(paper.summary);

  return {
    title: paper.title,
    description: plainSummary,
    openGraph: {
      type: "article",
      title: paper.title,
      description: plainSummary,
      publishedTime: paper.date,
      authors: paper.authors,
      url: `${SITE.url}${paper.href}`,
    },
    alternates: {
      canonical: `${SITE.url}${paper.href}`,
    },
    other,
  };
}

export default async function ResearchDetailPage({
  params,
}: PageProps<"/research/[slug]">) {
  const { slug } = await params;
  const paper = getResearchBySlug(slug);
  if (!paper) notFound();

  const catalog = getCatalogMap();
  const { content, toc } = await compileMarkdown(paper.body, catalog);
  const related = resolveRelated(paper.related);

  const pdfHref =
    paper.pdfUrl ?? (paper.pdfAsset ? resolveAsset(paper.pdfAsset)?.url : undefined);

  const plainCitation = `${paper.authors.join(", ")} (${paper.date.slice(0, 4)}). ${paper.title}. ${SITE.url}${paper.href}`;
  const bibtex =
    paper.bibtex?.trim() ??
    `@misc{lemoine${paper.date.slice(0, 4)}${paper.slug.replace(/[^a-z0-9]/gi, "")},\n  title  = {${paper.title}},\n  author = {${paper.authors.join(" and ")}},\n  year   = {${paper.date.slice(0, 4)}},\n  url    = {${SITE.url}${paper.href}}\n}`;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "ScholarlyArticle",
    headline: paper.title,
    description: stripMathDelimiters(paper.abstract ?? paper.summary),
    datePublished: paper.date,
    dateModified: paper.updated ?? paper.date,
    author: paper.authors.map((name) => ({
      "@type": "Person",
      name,
      url: SITE.url,
    })),
    url: `${SITE.url}${paper.href}`,
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <ArticleLayout
        toc={toc}
        header={
          <header className="border-b border-rule pb-8">
            <Link
              href="/research"
              className="inline-flex items-center gap-1.5 font-mono text-xs text-muted transition-colors hover:text-ink"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Research</span>
            </Link>

            <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] uppercase tracking-wider text-subtle">
              <span className="text-signal">
                {paper.status.replace("-", " ")}
              </span>
              <span>·</span>
              <span>{paper.kind.replace("-", " ")}</span>
              <span>·</span>
              <time dateTime={paper.date}>{formatShortDate(paper.date)}</time>
              <span>·</span>
              <span>{paper.readingMinutes} min read</span>
            </div>

            <h1 className="mt-3 font-serif text-4xl font-semibold leading-[1.12] tracking-tight text-ink sm:text-[2.75rem]">
              {paper.title}
            </h1>

            {paper.subtitle && (
              <p className="mt-2.5 font-serif text-xl italic leading-snug text-muted">
                {paper.subtitle}
              </p>
            )}

            <div className="mt-4 font-sans text-sm text-muted">
              {paper.authors.join(", ")}
            </div>

            {/* Action bar: Cite, PDF, Code, Copy Markdown */}
            <div className="no-print mt-6 flex flex-wrap items-center gap-2">
              <CitePopover bibtex={bibtex} plainCitation={plainCitation} />

              {pdfHref && (
                <a
                  href={pdfHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded border border-rule bg-surface px-2.5 py-1 font-mono text-xs text-ink transition-colors hover:border-rule-strong hover:bg-surface-raised"
                >
                  <FileText className="h-3.5 w-3.5 text-accent" />
                  <span>PDF</span>
                </a>
              )}

              {paper.codeUrl && (
                <a
                  href={paper.codeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded border border-rule bg-surface px-2.5 py-1 font-mono text-xs text-ink transition-colors hover:border-rule-strong hover:bg-surface-raised"
                >
                  <span>Code</span>
                  <ArrowUpRight className="h-3.5 w-3.5 text-muted" />
                </a>
              )}

              <CopyButton text={paper.rawMarkdown} label="Copy Markdown" />
            </div>

            {paper.abstract && (
              <div className="mt-7 rounded-sm border border-rule bg-surface/70 p-5">
                <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-subtle">
                  Abstract
                </div>
                <p className="mt-2 font-serif text-[0.98rem] leading-relaxed text-ink">
                  <InlineMath text={paper.abstract} />
                </p>
              </div>
            )}
          </header>
        }
        footer={<RelatedWorks items={related} />}
      >
        {content}
      </ArticleLayout>
    </>
  );
}
