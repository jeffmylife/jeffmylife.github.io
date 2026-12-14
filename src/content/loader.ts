import fs from "node:fs";
import path from "node:path";
import YAML from "yaml";
import {
  assetLockSchema,
  projectFrontmatterSchema,
  researchFrontmatterSchema,
  skillFrontmatterSchema,
  writingFrontmatterSchema,
  type AssetEntry,
  type AssetLock,
  type ContentCollection,
  type ContentSummary,
  type ProjectFrontmatter,
  type ResearchFrontmatter,
  type SkillFrontmatter,
  type WritingFrontmatter,
} from "./schemas";

const ROOT = process.cwd();
const CONTENT_DIR = path.join(ROOT, "content");
const ASSETS_LOCK_PATH = path.join(ROOT, "assets.lock.json");

export interface ResearchItem extends ResearchFrontmatter {
  slug: string;
  id: string;
  href: string;
  body: string;
  rawMarkdown: string;
  readingMinutes: number;
}

export interface WritingItem extends WritingFrontmatter {
  slug: string;
  id: string;
  href: string;
  body: string;
  rawMarkdown: string;
  readingMinutes: number;
}

export interface ProjectItem extends ProjectFrontmatter {
  slug: string;
  id: string;
  href: string;
  body: string;
  rawMarkdown: string;
}

export interface SkillItem extends SkillFrontmatter {
  slug: string;
  id: string;
  href: string;
  body: string;
  rawSkillMd: string;
}

export function includeDrafts(): boolean {
  if (process.env.INCLUDE_DRAFTS === "true") return true;
  if (process.env.VERCEL_ENV === "production") return false;
  return process.env.NODE_ENV !== "production";
}

function estimateReadingMinutes(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 220));
}

export function parseFrontmatter(raw: string): {
  data: Record<string, unknown>;
  body: string;
} {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) {
    throw new Error("Missing YAML frontmatter block delimited by ---");
  }
  const parsed = YAML.parse(match[1]);
  if (!parsed || typeof parsed !== "object") {
    throw new Error("Frontmatter did not parse to an object");
  }
  return {
    data: parsed as Record<string, unknown>,
    body: match[2].trim(),
  };
}

export function loadAssetLock(): AssetLock {
  if (!fs.existsSync(ASSETS_LOCK_PATH)) {
    return { baseUrl: "", assets: {} };
  }
  const raw = JSON.parse(fs.readFileSync(ASSETS_LOCK_PATH, "utf8"));
  return assetLockSchema.parse(raw);
}

export function resolveAsset(id: string): AssetEntry | null {
  const lock = loadAssetLock();
  return lock.assets[id] ?? null;
}

function listMarkdownFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".md"))
    .sort();
}

export function getAllResearch(opts?: { includeDrafts?: boolean }): ResearchItem[] {
  const showDrafts = opts?.includeDrafts ?? includeDrafts();
  const dir = path.join(CONTENT_DIR, "research");
  const items: ResearchItem[] = [];

  for (const file of listMarkdownFiles(dir)) {
    const slug = file.replace(/\.md$/, "");
    const raw = fs.readFileSync(path.join(dir, file), "utf8");
    const { data, body } = parseFrontmatter(raw);
    const frontmatter = researchFrontmatterSchema.parse(data);
    if (frontmatter.draft && !showDrafts) continue;

    items.push({
      ...frontmatter,
      slug,
      id: `research/${slug}`,
      href: `/research/${slug}`,
      body,
      rawMarkdown: raw,
      readingMinutes: estimateReadingMinutes(body),
    });
  }

  return items.sort((a, b) => (a.date < b.date ? 1 : -1));
}

export function getResearchBySlug(slug: string): ResearchItem | null {
  return getAllResearch().find((item) => item.slug === slug) ?? null;
}

export function getAllWriting(opts?: { includeDrafts?: boolean }): WritingItem[] {
  const showDrafts = opts?.includeDrafts ?? includeDrafts();
  const dir = path.join(CONTENT_DIR, "writing");
  const items: WritingItem[] = [];

  for (const file of listMarkdownFiles(dir)) {
    const slug = file.replace(/\.md$/, "");
    const raw = fs.readFileSync(path.join(dir, file), "utf8");
    const { data, body } = parseFrontmatter(raw);
    const frontmatter = writingFrontmatterSchema.parse(data);
    if (frontmatter.draft && !showDrafts) continue;

    items.push({
      ...frontmatter,
      slug,
      id: `writing/${slug}`,
      href: `/writing/${slug}`,
      body,
      rawMarkdown: raw,
      readingMinutes: estimateReadingMinutes(body),
    });
  }

  return items.sort((a, b) => (a.date < b.date ? 1 : -1));
}

export function getWritingBySlug(slug: string): WritingItem | null {
  return getAllWriting().find((item) => item.slug === slug) ?? null;
}

export function getAllProjects(opts?: { includeDrafts?: boolean }): ProjectItem[] {
  const showDrafts = opts?.includeDrafts ?? includeDrafts();
  const dir = path.join(CONTENT_DIR, "projects");
  const items: ProjectItem[] = [];

  for (const file of listMarkdownFiles(dir)) {
    const slug = file.replace(/\.md$/, "");
    const raw = fs.readFileSync(path.join(dir, file), "utf8");
    const { data, body } = parseFrontmatter(raw);
    const frontmatter = projectFrontmatterSchema.parse(data);
    if (frontmatter.draft && !showDrafts) continue;

    items.push({
      ...frontmatter,
      slug,
      id: `projects/${slug}`,
      href: `/projects/${slug}`,
      body,
      rawMarkdown: raw,
    });
  }

  return items.sort((a, b) => a.order - b.order);
}

export function getProjectBySlug(slug: string): ProjectItem | null {
  return getAllProjects().find((item) => item.slug === slug) ?? null;
}

export function getAllSkills(opts?: { includeDrafts?: boolean }): SkillItem[] {
  const showDrafts = opts?.includeDrafts ?? includeDrafts();
  const dir = path.join(CONTENT_DIR, "skills");
  if (!fs.existsSync(dir)) return [];

  const items: SkillItem[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const skillPath = path.join(dir, entry.name, "SKILL.md");
    if (!fs.existsSync(skillPath)) continue;

    const raw = fs.readFileSync(skillPath, "utf8");
    const { data, body } = parseFrontmatter(raw);
    const frontmatter = skillFrontmatterSchema.parse(data);
    if (frontmatter.draft && !showDrafts) continue;

    const slug = frontmatter.name;
    items.push({
      ...frontmatter,
      slug,
      id: `skills/${slug}`,
      href: `/skills/${slug}`,
      body,
      rawSkillMd: raw,
    });
  }

  return items.sort((a, b) => a.title.localeCompare(b.title));
}

export function getSkillBySlug(slug: string): SkillItem | null {
  return getAllSkills().find((item) => item.slug === slug) ?? null;
}

export function getCatalogMap(opts?: {
  includeDrafts?: boolean;
}): Record<string, ContentSummary> {
  const map: Record<string, ContentSummary> = {};

  for (const item of getAllResearch(opts)) {
    map[item.id] = {
      id: item.id,
      collection: "research",
      slug: item.slug,
      href: item.href,
      title: item.title,
      summary: item.summary,
      badge: item.kind.replace("-", " "),
      date: item.date,
    };
  }

  for (const item of getAllWriting(opts)) {
    map[item.id] = {
      id: item.id,
      collection: "writing",
      slug: item.slug,
      href: item.href,
      title: item.title,
      summary: item.summary,
      badge: item.kind,
      date: item.date,
    };
  }

  for (const item of getAllProjects(opts)) {
    map[item.id] = {
      id: item.id,
      collection: "projects",
      slug: item.slug,
      href: item.href,
      title: item.title,
      summary: item.summary,
      badge: item.kind,
      date: item.period,
    };
  }

  for (const item of getAllSkills(opts)) {
    map[item.id] = {
      id: item.id,
      collection: "skills",
      slug: item.slug,
      href: item.href,
      title: item.title,
      summary: item.description,
      badge: `skill · ${item.category}`,
      date: item.updated,
    };
  }

  return map;
}

export function getSearchIndex(): ContentSummary[] {
  return Object.values(getCatalogMap());
}

export function resolveRelated(ids: string[]): ContentSummary[] {
  const map = getCatalogMap();
  const results: ContentSummary[] = [];
  for (const id of ids) {
    if (map[id]) results.push(map[id]);
  }
  return results;
}

export function formatShortDate(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(year, (month || 1) - 1, day || 1));
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function collectionLabel(c: ContentCollection): string {
  switch (c) {
    case "research":
      return "Research";
    case "writing":
      return "Writing";
    case "projects":
      return "Projects";
    case "skills":
      return "Skills";
  }
}
