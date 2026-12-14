import { z } from "zod";
import { TOPICS } from "./site";

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must use YYYY-MM-DD format");

const topicEnum = z.enum(TOPICS);

export const assetEntrySchema = z.object({
  url: z.string().url(),
  mime: z.string().min(1),
  label: z.string().optional(),
  bytes: z.number().int().positive().optional(),
  poster: z.string().url().optional(),
  duration: z.string().optional(),
});

export const assetLockSchema = z.object({
  baseUrl: z.string().default(""),
  assets: z.record(z.string(), assetEntrySchema).default({}),
});

export type AssetEntry = z.infer<typeof assetEntrySchema>;
export type AssetLock = z.infer<typeof assetLockSchema>;

export const researchFrontmatterSchema = z.object({
  title: z.string().min(1),
  subtitle: z.string().optional(),
  kind: z.enum(["paper", "working-note", "book", "explainer"]),
  status: z.enum([
    "working-note",
    "preprint",
    "in-progress",
    "published",
    "seeking-feedback",
  ]),
  date: isoDate,
  updated: isoDate.optional(),
  authors: z.array(z.string().min(1)).default(["Jeffrey Lemoine"]),
  summary: z.string().min(1),
  abstract: z.string().optional(),
  topics: z.array(topicEnum).default([]),
  featured: z.boolean().default(false),
  draft: z.boolean().default(false),
  pdfAsset: z.string().optional(),
  pdfUrl: z.string().optional(),
  videoAsset: z.string().optional(),
  audioAsset: z.string().optional(),
  codeUrl: z.string().url().optional(),
  experienceId: z.string().optional(),
  bibtex: z.string().optional(),
  related: z.array(z.string()).default([]),
});

export type ResearchFrontmatter = z.infer<typeof researchFrontmatterSchema>;

export const writingFrontmatterSchema = z.object({
  title: z.string().min(1),
  kind: z.enum(["essay", "note"]),
  date: isoDate,
  updated: isoDate.optional(),
  summary: z.string().min(1),
  topics: z.array(topicEnum).default([]),
  featured: z.boolean().default(false),
  draft: z.boolean().default(false),
  related: z.array(z.string()).default([]),
});

export type WritingFrontmatter = z.infer<typeof writingFrontmatterSchema>;

export const projectFrontmatterSchema = z.object({
  title: z.string().min(1),
  kind: z.enum(["company", "project", "open-source"]),
  role: z.string().min(1),
  period: z.string().min(1),
  status: z.enum(["active", "ongoing", "shipped", "archived"]).default("active"),
  summary: z.string().min(1),
  url: z.string().url().optional(),
  repo: z.string().url().optional(),
  topics: z.array(topicEnum).default([]),
  highlights: z.array(z.string()).default([]),
  featured: z.boolean().default(false),
  order: z.number().int().default(100),
  draft: z.boolean().default(false),
  related: z.array(z.string()).default([]),
});

export type ProjectFrontmatter = z.infer<typeof projectFrontmatterSchema>;

export const skillFrontmatterSchema = z.object({
  name: z
    .string()
    .regex(/^[a-z0-9-]+$/, "Skill name must be lowercase kebab-case"),
  title: z.string().min(1),
  description: z.string().min(1),
  category: z.enum(["research", "engineering", "publishing", "operations"]),
  version: z.string().default("1.0.0"),
  updated: isoDate,
  tags: z.array(topicEnum).default([]),
  featured: z.boolean().default(false),
  draft: z.boolean().default(false),
});

export type SkillFrontmatter = z.infer<typeof skillFrontmatterSchema>;

export type ContentCollection = "research" | "writing" | "projects" | "skills";

export interface ContentSummary {
  id: string; // e.g. "research/free-above-sufficient-below"
  collection: ContentCollection;
  slug: string;
  href: string;
  title: string;
  summary: string;
  badge: string;
  date?: string;
}
