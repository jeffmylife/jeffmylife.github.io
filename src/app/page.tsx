import Link from "next/link";
import type { Route } from "next";
import { ArrowRight, ArrowUpRight, Sparkles } from "lucide-react";
import { SITE } from "@/content/site";
import { Plate } from "@/experiences/waist-field-wasm/Plate";
import {
  formatShortDate,
  getAllProjects,
  getAllResearch,
  getAllSkills,
  getAllWriting,
} from "@/content/loader";

export default function HomePage() {
  const research = getAllResearch();
  const writing = getAllWriting();
  const projects = getAllProjects();
  const skills = getAllSkills();

  const featuredResearch = research.filter((r) => r.featured).slice(0, 2);
  const featuredProjects = projects.filter((p) => p.featured).slice(0, 2);
  const recentWriting = writing.slice(0, 4);
  const featuredSkills = skills.slice(0, 3);

  return (
    <div className="mx-auto w-full max-w-5xl px-6 py-14 sm:py-20">
      {/* Masthead / Editorial Intro */}
      <section className="max-w-3xl">
        <div className="font-mono text-xs uppercase tracking-wider text-subtle">
          {SITE.location} · Software &amp; research
        </div>
        <h1 className="mt-3 font-serif text-4xl font-semibold leading-[1.12] tracking-tight text-ink sm:text-5xl">
          {SITE.tagline}
        </h1>
        <p className="mt-5 font-serif text-xl leading-relaxed text-muted">
          {SITE.bio}
        </p>

        <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-2 font-mono text-xs text-muted">
          {SITE.links.map((link) => (
            <a
              key={link.label}
              href={link.href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 underline decoration-rule-strong underline-offset-4 transition-colors hover:text-ink hover:decoration-ink"
            >
              <span>{link.label}</span>
              <ArrowUpRight className="h-3 w-3 text-subtle" />
            </a>
          ))}
        </div>
      </section>

      <section
        className="mt-10 flex items-center gap-4 border-y border-rule py-4 sm:gap-6"
        aria-label="Interactive lab"
      >
        <Plate className="hidden h-20 w-24 shrink-0 sm:block" />
        <div>
          <div className="font-mono text-[11px] uppercase tracking-wider text-signal">
            Lab · Interactive
          </div>
          <h2 className="mt-1 font-serif text-xl font-semibold tracking-tight">
            <Link href="/lab" className="hover:text-accent">
              What can an agent do that the logs never show?
            </Link>
          </h2>
          <p className="mt-1 text-sm text-muted">
            Two 3D audits on public benchmark data. Watch requests the logs said
            were safe turn out not to be.
          </p>
          <div className="mt-2.5 flex flex-wrap gap-x-6 gap-y-2 text-sm text-accent">
            <Link
              href="/lab?study=observation&population=logged&checks=CT"
              className="inline-flex items-center gap-1 hover:underline"
            >
              Airline: 396 bookings the logs never showed{" "}
              <ArrowRight size={14} />
            </Link>
            <Link
              href="/lab?study=reach&rail=original&choice=off"
              className="inline-flex items-center gap-1 hover:underline"
            >
              Retail: a refund option nobody used <ArrowRight size={14} />
            </Link>
          </div>
        </div>
      </section>

      {/* Now Strip */}
      <section className="border-b border-rule py-7">
        <div className="grid gap-6 md:grid-cols-3">
          {SITE.now.map((item) => (
            <Link
              key={item.label}
              href={item.href as Route}
              className="group block"
            >
              <div className="flex items-center justify-between font-mono text-[11px] uppercase tracking-wider text-subtle">
                <span>{item.label}</span>
                <ArrowRight className="h-3 w-3 text-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-accent" />
              </div>
              <p className="mt-2 font-sans text-sm leading-relaxed text-muted transition-colors group-hover:text-ink">
                {item.text}
              </p>
            </Link>
          ))}
        </div>
      </section>

      {/* Selected Research */}
      <section className="mt-16">
        <SectionHeader
          eyebrow="Research"
          title="Papers & Working Notes"
          href="/research"
          linkLabel="All research"
        />

        <div className="mt-6 grid gap-5 md:grid-cols-2">
          {featuredResearch.map((paper) => (
            <Link
              key={paper.slug}
              href={paper.href as Route}
              className="group flex flex-col justify-between rounded-sm border border-rule bg-surface/55 p-6 transition-colors hover:border-rule-strong hover:bg-surface"
            >
              <div>
                <div className="flex items-center justify-between gap-2 font-mono text-[11px] uppercase tracking-wider text-subtle">
                  <span className="text-signal">
                    {paper.status.replace("-", " ")}
                  </span>
                  <span>{formatShortDate(paper.date)}</span>
                </div>
                <h3 className="mt-2.5 font-serif text-2xl font-semibold leading-snug tracking-tight text-ink transition-colors group-hover:text-accent">
                  {paper.title}
                </h3>
                {paper.subtitle && (
                  <p className="mt-1 font-serif text-sm italic text-muted">
                    {paper.subtitle}
                  </p>
                )}
                <p className="mt-3 font-sans text-sm leading-relaxed text-muted">
                  {paper.summary}
                </p>
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-rule pt-4 font-mono text-[11px] text-subtle">
                <div className="flex items-center gap-2">
                  <span>{paper.kind.replace("-", " ")}</span>
                  {paper.experienceId && (
                    <span className="inline-flex items-center gap-1 rounded-sm bg-accent-soft px-1.5 py-0.5 text-accent">
                      <Sparkles className="h-3 w-3" />
                      interactive
                    </span>
                  )}
                </div>
                <span className="inline-flex items-center gap-1 text-accent">
                  Read
                  <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                </span>
              </div>
            </Link>
          ))}
        </div>

        {/* Additional research rows */}
        {research.length > featuredResearch.length && (
          <div className="mt-4 divide-y divide-rule border-t border-rule">
            {research
              .filter((r) => !featuredResearch.some((f) => f.slug === r.slug))
              .map((paper) => (
                <Link
                  key={paper.slug}
                  href={paper.href as Route}
                  className="group flex flex-col justify-between gap-2 py-4 sm:flex-row sm:items-baseline"
                >
                  <div className="min-w-0">
                    <span className="font-serif text-lg font-medium text-ink transition-colors group-hover:text-accent">
                      {paper.title}
                    </span>
                    <span className="ml-2.5 font-mono text-[11px] uppercase tracking-wider text-subtle">
                      {paper.status.replace("-", " ")}
                    </span>
                  </div>
                  <span className="shrink-0 font-mono text-xs text-subtle">
                    {formatShortDate(paper.date)}
                  </span>
                </Link>
              ))}
          </div>
        )}
      </section>

      {/* Building & Writing two-column split */}
      <div className="mt-20 grid gap-14 lg:grid-cols-12">
        {/* Writing stream */}
        <section className="lg:col-span-7">
          <SectionHeader
            eyebrow="Writing"
            title="Essays & Short Notes"
            href="/writing"
            linkLabel="All writing"
          />

          <div className="mt-5 divide-y divide-rule border-t border-rule">
            {recentWriting.map((post) => (
              <Link
                key={post.slug}
                href={post.href as Route}
                className="group block py-5"
              >
                <div className="flex items-center gap-2.5 font-mono text-[11px] uppercase tracking-wider text-subtle">
                  <span
                    className={
                      post.kind === "essay" ? "text-accent" : "text-subtle"
                    }
                  >
                    {post.kind}
                  </span>
                  <span>·</span>
                  <span>{formatShortDate(post.date)}</span>
                  <span>·</span>
                  <span>{post.readingMinutes} min</span>
                </div>
                <h3 className="mt-1.5 font-serif text-xl font-semibold leading-snug text-ink transition-colors group-hover:text-accent">
                  {post.title}
                </h3>
                <p className="mt-1.5 font-sans text-sm leading-relaxed text-muted">
                  {post.summary}
                </p>
              </Link>
            ))}
          </div>
        </section>

        {/* Companies & Projects */}
        <section className="lg:col-span-5">
          <SectionHeader
            eyebrow="Work"
            title="Companies & Projects"
            href="/projects"
            linkLabel="All work"
          />

          <div className="mt-5 space-y-4">
            {featuredProjects.map((project) => (
              <Link
                key={project.slug}
                href={project.href as Route}
                className="group block rounded-sm border border-rule bg-surface/50 p-5 transition-colors hover:border-rule-strong hover:bg-surface"
              >
                <div className="flex items-center justify-between gap-2 font-mono text-[11px] uppercase tracking-wider text-subtle">
                  <span>{project.kind}</span>
                  <span>{project.period}</span>
                </div>
                <h3 className="mt-1.5 font-serif text-xl font-semibold text-ink transition-colors group-hover:text-accent">
                  {project.title}
                </h3>
                <p className="mt-1.5 font-sans text-sm leading-relaxed text-muted">
                  {project.summary}
                </p>
              </Link>
            ))}

            {projects
              .filter((p) => !featuredProjects.some((f) => f.slug === p.slug))
              .map((project) => (
                <Link
                  key={project.slug}
                  href={project.href as Route}
                  className="group flex items-baseline justify-between gap-4 border-t border-rule pt-4"
                >
                  <div>
                    <div className="font-serif text-base font-medium text-ink transition-colors group-hover:text-accent">
                      {project.title}
                    </div>
                    <div className="mt-0.5 font-sans text-xs text-muted">
                      {project.role} · {project.period}
                    </div>
                  </div>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-accent" />
                </Link>
              ))}
          </div>
        </section>
      </div>

      {/* Knowledge System & Agent Skills */}
      <section className="mt-20 border-t border-rule pt-12">
        <SectionHeader
          eyebrow="System"
          title="Agent Skills & Research Loop"
          href="/skills"
          linkLabel="Browse skills"
        />
        <p className="mt-3 max-w-2xl font-sans text-sm leading-relaxed text-muted">
          Step-by-step workflows from my research knowledge base: checking for
          prior work, trying to disprove a claim, publishing safely. Each one is
          published as-is in the Agent Skills{" "}
          <code className="rounded border border-rule bg-surface px-1 py-0.5 font-mono text-xs text-ink">
            SKILL.md
          </code>{" "}
          format, so people and coding agents can read it or download it.
        </p>

        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {featuredSkills.map((skill) => (
            <Link
              key={skill.slug}
              href={skill.href as Route}
              className="group flex flex-col justify-between rounded-sm border border-rule bg-paper p-5 transition-colors hover:border-rule-strong hover:bg-surface/60"
            >
              <div>
                <div className="font-mono text-[11px] uppercase tracking-wider text-subtle">
                  {skill.category} · v{skill.version}
                </div>
                <h3 className="mt-1.5 font-serif text-lg font-semibold text-ink transition-colors group-hover:text-accent">
                  {skill.title}
                </h3>
                <p className="mt-1.5 font-sans text-xs leading-relaxed text-muted">
                  {skill.description}
                </p>
              </div>
              <div className="mt-4 font-mono text-[11px] text-accent">
                /{skill.name}/SKILL.md →
              </div>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}

function SectionHeader({
  eyebrow,
  title,
  href,
  linkLabel,
}: {
  eyebrow: string;
  title: string;
  href: Route;
  linkLabel: string;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <div className="font-mono text-[11px] uppercase tracking-wider text-subtle">
          {eyebrow}
        </div>
        <h2 className="mt-1 font-serif text-2xl font-semibold tracking-tight text-ink">
          {title}
        </h2>
      </div>
      <Link
        href={href}
        className="inline-flex items-center gap-1 font-mono text-xs text-accent transition-colors hover:underline underline-offset-4"
      >
        <span>{linkLabel}</span>
        <ArrowRight className="h-3.5 w-3.5" />
      </Link>
    </div>
  );
}
