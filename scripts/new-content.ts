import fs from "node:fs";
import path from "node:path";

type ScaffoldKind = "paper" | "working-note" | "essay" | "note" | "project" | "skill";

const VALID_KINDS: ScaffoldKind[] = [
  "paper",
  "working-note",
  "essay",
  "note",
  "project",
  "skill",
];

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function toSlug(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function main() {
  const [, , rawKind, rawSlug, rawTitle] = process.argv;

  if (!rawKind || !rawSlug || !VALID_KINDS.includes(rawKind as ScaffoldKind)) {
    console.error(
      `Usage: pnpm new <${VALID_KINDS.join("|")}> <slug> ["Title"]`,
    );
    process.exit(1);
  }

  const kind = rawKind as ScaffoldKind;
  const slug = toSlug(rawSlug);
  const title =
    rawTitle ||
    slug
      .split("-")
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ");
  const date = todayIso();

  let targetPath: string;
  let template: string;

  switch (kind) {
    case "paper":
    case "working-note":
      targetPath = path.join(process.cwd(), "content", "research", `${slug}.md`);
      template = `---
title: "${title}"
subtitle: ""
kind: ${kind}
status: ${kind === "paper" ? "preprint" : "working-note"}
date: "${date}"
authors:
  - Jeffrey Lemoine
summary: "One-sentence summary of the result."
abstract: "Concise abstract."
topics:
  - agents
featured: false
draft: true
related: []
---

## Motivation

Start here. Use \`:::theorem{title="..."}\`, \`:::sidenote{label="..."}\`, and standard LaTeX math ($x + y$).
`;
      break;

    case "essay":
    case "note":
      targetPath = path.join(process.cwd(), "content", "writing", `${slug}.md`);
      template = `---
title: "${title}"
kind: ${kind}
date: "${date}"
summary: "One-sentence summary."
topics:
  - agents
featured: false
draft: true
related: []
---

Write in plain Markdown. Link to other site entries with \`[Label](ref:research/free-above-sufficient-below)\`.
`;
      break;

    case "project":
      targetPath = path.join(process.cwd(), "content", "projects", `${slug}.md`);
      template = `---
title: "${title}"
kind: project
role: "Creator"
period: "${date.slice(0, 4)} — Present"
status: active
summary: "One-sentence summary of what this project does."
topics:
  - programming
highlights:
  - "Key highlight or engineering lesson."
featured: false
order: 50
draft: true
related: []
---

## Overview

Describe what you built and why it matters.
`;
      break;

    case "skill":
      targetPath = path.join(
        process.cwd(),
        "content",
        "skills",
        slug,
        "SKILL.md",
      );
      template = `---
name: ${slug}
title: "${title}"
description: "When and why an agent should use this skill."
category: research
version: "1.0.0"
updated: "${date}"
tags:
  - skills
featured: false
draft: true
---

## When to use

Describe the trigger condition clearly.

## Procedure

1. Step one.
2. Step two.
`;
      break;
  }

  if (fs.existsSync(targetPath)) {
    console.error(`File already exists: ${targetPath}`);
    process.exit(1);
  }

  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  fs.writeFileSync(targetPath, template, "utf8");
  console.log(`✓ Created ${path.relative(process.cwd(), targetPath)} (draft: true)`);
}

main();
