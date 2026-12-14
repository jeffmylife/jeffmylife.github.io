import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Download } from "lucide-react";
import {
  formatShortDate,
  getAllSkills,
  getCatalogMap,
  getSkillBySlug,
} from "@/content/loader";
import { compileMarkdown } from "@/content/markdown";
import { SITE } from "@/content/site";
import { ArticleLayout } from "@/components/editorial/ArticleLayout";
import { CopyButton } from "@/components/ui/CopyButton";

export function generateStaticParams() {
  return getAllSkills().map((skill) => ({ slug: skill.slug }));
}

export async function generateMetadata({
  params,
}: PageProps<"/skills/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const skill = getSkillBySlug(slug);
  if (!skill) return { title: "Not Found" };

  return {
    title: `${skill.title} (Skill)`,
    description: skill.description,
  };
}

export default async function SkillDetailPage({
  params,
}: PageProps<"/skills/[slug]">) {
  const { slug } = await params;
  const skill = getSkillBySlug(slug);
  if (!skill) notFound();

  const catalog = getCatalogMap();
  const { content, toc } = await compileMarkdown(skill.body, catalog);
  const rawUrl = `${SITE.url}/skills/${skill.slug}/SKILL.md`;
  const curlCommand = `mkdir -p .claude/skills/${skill.slug} && curl -fsSL ${rawUrl} -o .claude/skills/${skill.slug}/SKILL.md`;

  return (
    <ArticleLayout
      toc={toc}
      header={
        <header className="border-b border-rule pb-8">
          <Link
            href="/skills"
            className="inline-flex items-center gap-1.5 font-mono text-xs text-muted transition-colors hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Skills &amp; System</span>
          </Link>

          <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] uppercase tracking-wider text-subtle">
            <span className="text-accent">{skill.category}</span>
            <span>·</span>
            <span>{skill.name}</span>
            <span>·</span>
            <span>v{skill.version}</span>
            <span>·</span>
            <span>Updated {formatShortDate(skill.updated)}</span>
          </div>

          <h1 className="mt-3 font-serif text-4xl font-semibold leading-[1.12] tracking-tight text-ink">
            {skill.title}
          </h1>

          <p className="mt-3 font-serif text-lg leading-relaxed text-muted">
            {skill.description}
          </p>

          <div className="no-print mt-6 flex flex-wrap items-center gap-2">
            <CopyButton text={skill.rawSkillMd} label="Copy SKILL.md" />
            <CopyButton text={curlCommand} label="Copy install command" />
            <a
              href={`/skills/${skill.slug}/SKILL.md`}
              className="inline-flex items-center gap-1.5 rounded border border-rule bg-surface px-2.5 py-1 font-mono text-xs text-ink transition-colors hover:border-rule-strong hover:bg-surface-raised"
            >
              <Download className="h-3.5 w-3.5 text-muted" />
              <span>Raw file</span>
            </a>
          </div>
        </header>
      }
    >
      {content}
    </ArticleLayout>
  );
}
