import type { Metadata } from "next";
import Link from "next/link";
import type { Route } from "next";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { getAllProjects } from "@/content/loader";

export const metadata: Metadata = {
  title: "Projects & Companies",
  description:
    "Companies, engineering systems, research programs, and software built by Jeffrey Lemoine.",
};

export default function ProjectsIndexPage() {
  const projects = getAllProjects();

  return (
    <div className="mx-auto w-full max-w-4xl px-6 py-14 sm:py-16">
      <header className="max-w-2xl">
        <div className="font-mono text-xs uppercase tracking-wider text-subtle">
          Work
        </div>
        <h1 className="mt-2 font-serif text-4xl font-semibold tracking-tight text-ink">
          Companies &amp; Projects
        </h1>
        <p className="mt-3 font-serif text-lg leading-relaxed text-muted">
          Ventures, software platforms, and ongoing technical systems — spanning
          conversational AI for sales and marketing (GTM), formal authorization
          research, and personal research infrastructure.
        </p>
      </header>

      <div className="mt-12 space-y-6">
        {projects.map((project) => (
          <article
            key={project.slug}
            className="rounded-sm border border-rule bg-surface/45 p-6 transition-colors hover:border-rule-strong hover:bg-surface/80"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] uppercase tracking-wider text-subtle">
              <div className="flex items-center gap-2">
                <span className="text-accent">{project.kind}</span>
                <span>·</span>
                <span>{project.role}</span>
              </div>
              <span>{project.period}</span>
            </div>

            <Link href={project.href as Route} className="group mt-2 block">
              <h2 className="font-serif text-2xl font-semibold tracking-tight text-ink transition-colors group-hover:text-accent">
                {project.title}
              </h2>
            </Link>

            <p className="mt-2 font-sans text-sm leading-relaxed text-muted">
              {project.summary}
            </p>

            {project.highlights.length > 0 && (
              <ul className="mt-4 space-y-1.5 border-t border-rule pt-4 font-sans text-xs leading-relaxed text-muted">
                {project.highlights.map((h) => (
                  <li key={h} className="flex gap-2">
                    <span className="text-subtle">—</span>
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-4 font-mono text-xs">
              <div className="flex items-center gap-4">
                {project.url && (
                  <a
                    href={project.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-muted hover:text-ink"
                  >
                    <span>Website</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                )}
                {project.repo && (
                  <a
                    href={project.repo}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-muted hover:text-ink"
                  >
                    <span>Repository</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>

              <Link
                href={project.href as Route}
                className="inline-flex items-center gap-1 text-accent hover:underline underline-offset-4"
              >
                <span>Details</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
