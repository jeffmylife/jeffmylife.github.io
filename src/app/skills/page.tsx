import type { Metadata } from "next";
import Link from "next/link";
import type { Route } from "next";
import { ArrowRight, Download } from "lucide-react";
import { formatShortDate, getAllSkills } from "@/content/loader";

export const metadata: Metadata = {
  title: "Skills & Knowledge System",
  description:
    "Public Agent Skills from Jeffrey Lemoine's research workflow, and how that workflow fits together.",
};

export default function SkillsIndexPage() {
  const skills = getAllSkills();

  return (
    <div className="mx-auto w-full max-w-4xl px-6 py-14 sm:py-16">
      <header className="max-w-2xl">
        <div className="font-mono text-xs uppercase tracking-wider text-subtle">
          System &amp; Agent Skills
        </div>
        <h1 className="mt-2 font-serif text-4xl font-semibold tracking-tight text-ink">
          Reusable Workflows for Research &amp; Publishing
        </h1>
        <p className="mt-3 font-serif text-lg leading-relaxed text-muted">
          Step-by-step procedures from my local-first research knowledge base.
          Every skill is published as-is in the{" "}
          <code className="rounded border border-rule bg-surface px-1.5 py-0.5 font-mono text-sm text-ink">
            SKILL.md
          </code>{" "}
          format, so people and agents can read, copy, or fetch it.
        </p>
      </header>

      {/* Loop Diagram */}
      <section className="mt-10 rounded-sm border border-rule bg-surface/60 p-5 sm:p-6">
        <div className="font-mono text-[11px] uppercase tracking-wider text-subtle">
          Research-to-Publication Loop
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-4">
          {[
            {
              step: "01",
              title: "Ingest & Synthesize",
              desc: "Private reading and notes, organized into a linked local wiki.",
            },
            {
              step: "02",
              title: "Sweep & Falsify",
              desc: "Check for prior work, then write down what result would kill the idea before testing it.",
            },
            {
              step: "03",
              title: "Draft & Model",
              desc: "LaTeX manuscripts alongside interactive web explainers.",
            },
            {
              step: "04",
              title: "Sanitized Export",
              desc: "One approved piece at a time, through a pull request with schema, math, and leak checks.",
            },
          ].map((stage) => (
            <div
              key={stage.step}
              className="rounded-sm border border-rule bg-paper p-3.5"
            >
              <div className="font-mono text-[10px] text-accent">
                {stage.step}
              </div>
              <div className="mt-1 font-serif text-sm font-semibold text-ink">
                {stage.title}
              </div>
              <p className="mt-1 font-sans text-xs leading-relaxed text-muted">
                {stage.desc}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Skills catalog */}
      <section className="mt-12">
        <h2 className="font-mono text-xs font-medium uppercase tracking-wider text-subtle">
          Public Skills Catalog ({skills.length})
        </h2>

        <div className="mt-4 divide-y divide-rule border-t border-rule">
          {skills.map((skill) => (
            <article key={skill.slug} className="py-7">
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] uppercase tracking-wider text-subtle">
                <div className="flex items-center gap-2">
                  <span className="text-accent">{skill.category}</span>
                  <span>·</span>
                  <span>{skill.name}</span>
                  <span>·</span>
                  <span>v{skill.version}</span>
                </div>
                <span>Updated {formatShortDate(skill.updated)}</span>
              </div>

              <Link href={skill.href as Route} className="group mt-2 block">
                <h3 className="font-serif text-2xl font-semibold tracking-tight text-ink transition-colors group-hover:text-accent">
                  {skill.title}
                </h3>
              </Link>

              <p className="mt-2 font-sans text-sm leading-relaxed text-muted">
                {skill.description}
              </p>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 font-mono text-xs">
                <a
                  href={`/skills/${skill.slug}/SKILL.md`}
                  className="inline-flex items-center gap-1.5 text-muted transition-colors hover:text-ink"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Raw SKILL.md</span>
                </a>
                <Link
                  href={skill.href as Route}
                  className="inline-flex items-center gap-1 text-accent hover:underline underline-offset-4"
                >
                  <span>Inspect skill</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
