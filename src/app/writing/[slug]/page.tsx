import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import {
  formatShortDate,
  getAllWriting,
  getCatalogMap,
  getWritingBySlug,
  resolveRelated,
} from "@/content/loader";
import { compileMarkdown } from "@/content/markdown";
import { SITE } from "@/content/site";
import { ArticleLayout } from "@/components/editorial/ArticleLayout";
import { RelatedWorks } from "@/components/editorial/Primitives";
import { CopyButton } from "@/components/ui/CopyButton";

export function generateStaticParams() {
  return getAllWriting().map((post) => ({ slug: post.slug }));
}

export async function generateMetadata({
  params,
}: PageProps<"/writing/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const post = getWritingBySlug(slug);
  if (!post) return { title: "Not Found" };

  return {
    title: post.title,
    description: post.summary,
    openGraph: {
      type: "article",
      title: post.title,
      description: post.summary,
      publishedTime: post.date,
      authors: [SITE.name],
      url: `${SITE.url}${post.href}`,
    },
    alternates: {
      canonical: `${SITE.url}${post.href}`,
    },
  };
}

export default async function WritingDetailPage({
  params,
}: PageProps<"/writing/[slug]">) {
  const { slug } = await params;
  const post = getWritingBySlug(slug);
  if (!post) notFound();

  const catalog = getCatalogMap();
  const { content, toc } = await compileMarkdown(post.body, catalog);
  const related = resolveRelated(post.related);

  return (
    <ArticleLayout
      toc={toc}
      header={
        <header className="border-b border-rule pb-8">
          <Link
            href="/writing"
            className="inline-flex items-center gap-1.5 font-mono text-xs text-muted transition-colors hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Writing</span>
          </Link>

          <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] uppercase tracking-wider text-subtle">
            <span className="text-accent">{post.kind}</span>
            <span>·</span>
            <time dateTime={post.date}>{formatShortDate(post.date)}</time>
            {post.updated && post.updated !== post.date && (
              <>
                <span>·</span>
                <span>Updated {formatShortDate(post.updated)}</span>
              </>
            )}
            <span>·</span>
            <span>{post.readingMinutes} min read</span>
          </div>

          <h1 className="mt-3 font-serif text-4xl font-semibold leading-[1.12] tracking-tight text-ink sm:text-[2.65rem]">
            {post.title}
          </h1>

          <p className="mt-4 font-serif text-lg leading-relaxed text-muted">
            {post.summary}
          </p>

          <div className="no-print mt-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {post.topics.map((topic) => (
                <span
                  key={topic}
                  className="rounded-sm border border-rule bg-surface px-2 py-0.5 font-mono text-[11px] text-muted"
                >
                  {topic}
                </span>
              ))}
            </div>
            <CopyButton text={post.rawMarkdown} label="Copy Markdown" />
          </div>
        </header>
      }
      footer={<RelatedWorks items={related} />}
    >
      {content}
    </ArticleLayout>
  );
}
