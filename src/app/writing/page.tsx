import type { Metadata } from "next";
import { formatShortDate, getAllWriting } from "@/content/loader";
import { WritingIndex } from "@/components/writing/WritingIndex";

export const metadata: Metadata = {
  title: "Writing",
  description:
    "Essays and short notes on software engineering, AI systems, authorization, and building companies.",
};

export default function WritingPage() {
  const posts = getAllWriting().map((p) => ({
    slug: p.slug,
    href: p.href,
    title: p.title,
    kind: p.kind,
    date: p.date,
    formattedDate: formatShortDate(p.date),
    summary: p.summary,
    readingMinutes: p.readingMinutes,
    topics: p.topics,
  }));

  return (
    <div className="mx-auto w-full max-w-4xl px-6 py-14 sm:py-16">
      <header className="max-w-2xl">
        <div className="font-mono text-xs uppercase tracking-wider text-subtle">
          Writing
        </div>
        <h1 className="mt-2 font-serif text-4xl font-semibold tracking-tight text-ink">
          Essays &amp; Short Notes
        </h1>
        <p className="mt-3 font-serif text-lg leading-relaxed text-muted">
          Longer essays alongside shorter working thoughts — one chronological
          stream covering software architecture, agents, startups, and lessons
          from shipping.
        </p>
      </header>

      <div className="mt-10">
        <WritingIndex items={posts} />
      </div>
    </div>
  );
}
