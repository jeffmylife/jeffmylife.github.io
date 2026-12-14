import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowUpRight } from "lucide-react";
import {
  getAllProjects,
  getCatalogMap,
  getProjectBySlug,
  resolveRelated,
} from "@/content/loader";
import { compileMarkdown } from "@/content/markdown";
import { ArticleLayout } from "@/components/editorial/ArticleLayout";
import { RelatedWorks } from "@/components/editorial/Primitives";

export function generateStaticParams() {
  return getAllProjects().map((project) => ({ slug: project.slug }));
}

export async function generateMetadata({
  params,
}: PageProps<"/projects/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const project = getProjectBySlug(slug);
  if (!project) return { title: "Not Found" };

  return {
    title: project.title,
    description: project.summary,
  };
}

export default async function ProjectDetailPage({
  params,
}: PageProps<"/projects/[slug]">) {
  const { slug } = await params;
  const project = getProjectBySlug(slug);
  if (!project) notFound();

  const catalog = getCatalogMap();
  const { content, toc } = await compileMarkdown(project.body, catalog);
  const related = resolveRelated(project.related);

  return (
    <ArticleLayout
      toc={toc}
      header={
        <header className="border-b border-rule pb-8">
          <Link
            href="/projects"
            className="inline-flex items-center gap-1.5 font-mono text-xs text-muted transition-colors hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Projects &amp; Companies</span>
          </Link>

          <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] uppercase tracking-wider text-subtle">
            <span className="text-accent">{project.kind}</span>
            <span>·</span>
            <span>{project.role}</span>
            <span>·</span>
            <span>{project.period}</span>
          </div>

          <h1 className="mt-3 font-serif text-4xl font-semibold leading-[1.12] tracking-tight text-ink sm:text-[2.65rem]">
            {project.title}
          </h1>

          <p className="mt-4 font-serif text-lg leading-relaxed text-muted">
            {project.summary}
          </p>

          {(project.url || project.repo) && (
            <div className="mt-5 flex flex-wrap gap-2">
              {project.url && (
                <a
                  href={project.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded border border-rule bg-surface px-3 py-1.5 font-mono text-xs text-ink transition-colors hover:border-rule-strong hover:bg-surface-raised"
                >
                  <span>Visit site</span>
                  <ArrowUpRight className="h-3.5 w-3.5 text-muted" />
                </a>
              )}
              {project.repo && (
                <a
                  href={project.repo}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded border border-rule bg-surface px-3 py-1.5 font-mono text-xs text-ink transition-colors hover:border-rule-strong hover:bg-surface-raised"
                >
                  <span>Source code</span>
                  <ArrowUpRight className="h-3.5 w-3.5 text-muted" />
                </a>
              )}
            </div>
          )}
        </header>
      }
      footer={<RelatedWorks items={related} />}
    >
      {content}
    </ArticleLayout>
  );
}
