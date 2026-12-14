"use client";

import { useState } from "react";
import Link from "next/link";
import type { Route } from "next";
import { Tabs } from "@base-ui/react/tabs";

export interface WritingListItem {
  slug: string;
  href: string;
  title: string;
  kind: "essay" | "note";
  date: string;
  formattedDate: string;
  summary: string;
  readingMinutes: number;
  topics: string[];
}

export function WritingIndex({ items }: { items: WritingListItem[] }) {
  const [filter, setFilter] = useState<"all" | "essay" | "note">("all");

  const visible =
    filter === "all" ? items : items.filter((item) => item.kind === filter);

  const essayCount = items.filter((i) => i.kind === "essay").length;
  const noteCount = items.filter((i) => i.kind === "note").length;

  return (
    <div>
      <Tabs.Root
        value={filter}
        onValueChange={(val) => setFilter(val as "all" | "essay" | "note")}
      >
        <Tabs.List className="inline-flex items-center gap-1 rounded border border-rule bg-surface p-1 font-mono text-xs">
          <Tabs.Tab
            value="all"
            className="rounded-sm px-3 py-1 text-muted transition-colors data-[active]:bg-surface-raised data-[active]:text-ink data-[active]:shadow-card cursor-pointer"
          >
            All ({items.length})
          </Tabs.Tab>
          <Tabs.Tab
            value="essay"
            className="rounded-sm px-3 py-1 text-muted transition-colors data-[active]:bg-surface-raised data-[active]:text-ink data-[active]:shadow-card cursor-pointer"
          >
            Essays ({essayCount})
          </Tabs.Tab>
          <Tabs.Tab
            value="note"
            className="rounded-sm px-3 py-1 text-muted transition-colors data-[active]:bg-surface-raised data-[active]:text-ink data-[active]:shadow-card cursor-pointer"
          >
            Notes ({noteCount})
          </Tabs.Tab>
        </Tabs.List>
      </Tabs.Root>

      <div className="mt-8 divide-y divide-rule border-t border-rule">
        {visible.map((post) => (
          <article key={post.slug} className="py-7">
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-subtle">
              <span
                className={
                  post.kind === "essay" ? "text-accent" : "text-subtle"
                }
              >
                {post.kind}
              </span>
              <span>·</span>
              <time dateTime={post.date}>{post.formattedDate}</time>
              <span>·</span>
              <span>{post.readingMinutes} min read</span>
            </div>

            <Link href={post.href as Route} className="group mt-2 block">
              <h2 className="font-serif text-2xl font-semibold tracking-tight text-ink transition-colors group-hover:text-accent">
                {post.title}
              </h2>
            </Link>

            <p className="mt-2 font-sans text-sm leading-relaxed text-muted">
              {post.summary}
            </p>

            {post.topics.length > 0 && (
              <div className="mt-3.5 flex flex-wrap gap-1.5">
                {post.topics.map((topic) => (
                  <span
                    key={topic}
                    className="rounded-sm border border-rule bg-surface px-2 py-0.5 font-mono text-[11px] text-muted"
                  >
                    {topic}
                  </span>
                ))}
              </div>
            )}
          </article>
        ))}
      </div>
    </div>
  );
}
