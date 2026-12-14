import type { Metadata } from "next";
import Link from "next/link";
import type { Route } from "next";
import { ArrowRight, Sparkles } from "lucide-react";
import { formatShortDate, getAllResearch } from "@/content/loader";
import { InlineMath } from "@/components/editorial/InlineMath";

export const metadata: Metadata = {
  title: "Research",
  description:
    "Papers, math notes, and interactive models on what services must check for themselves when AI agents act through them.",
};

export default function ResearchIndexPage() {
  const papers = getAllResearch();

  return (
    <div className="mx-auto w-full max-w-4xl px-6 py-14 sm:py-16">
      <header className="max-w-2xl">
        <div className="font-mono text-xs uppercase tracking-wider text-subtle">
          Research Archive
        </div>
        <h1 className="mt-2 font-serif text-4xl font-semibold tracking-tight text-ink">
          Papers, Notes &amp; Explainers
        </h1>
        <p className="mt-3 font-serif text-lg leading-relaxed text-muted">
          AI agents can now write software nobody reviews. This research asks
          what the systems underneath — payment services, stores, shared team
          workspaces — must check for themselves to stay safe anyway. Each paper
          opens in plain language, and the formal details follow. Some include
          interactive models you can try.
        </p>
      </header>

      <div className="mt-12 divide-y divide-rule border-t border-rule">
        {papers.map((paper) => (
          <article key={paper.slug} className="py-8">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] uppercase tracking-wider text-subtle">
              <span className="text-signal">
                {paper.status.replace("-", " ")}
              </span>
              <span>·</span>
              <span>{paper.kind.replace("-", " ")}</span>
              <span>·</span>
              <span>{formatShortDate(paper.date)}</span>
              {paper.experienceId && (
                <>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1 text-accent">
                    <Sparkles className="h-3 w-3" />
                    Interactive model
                  </span>
                </>
              )}
            </div>

            <Link href={paper.href as Route} className="group mt-2 block">
              <h2 className="font-serif text-2xl font-semibold tracking-tight text-ink transition-colors group-hover:text-accent sm:text-3xl">
                {paper.title}
              </h2>
              {paper.subtitle && (
                <p className="mt-1 font-serif text-base italic text-muted">
                  {paper.subtitle}
                </p>
              )}
            </Link>

            <p className="mt-3 font-sans text-sm leading-relaxed text-muted">
              <InlineMath text={paper.summary} />
            </p>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                {paper.topics.map((topic) => (
                  <span
                    key={topic}
                    className="rounded-sm border border-rule bg-surface px-2 py-0.5 font-mono text-[11px] text-muted"
                  >
                    {topic}
                  </span>
                ))}
              </div>
              <Link
                href={paper.href as Route}
                className="inline-flex items-center gap-1 font-mono text-xs text-accent hover:underline underline-offset-4"
              >
                <span>Open paper</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
