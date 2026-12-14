import fs from "node:fs";
import path from "node:path";
import katex from "katex";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import remarkDirective from "remark-directive";
import remarkRehype from "remark-rehype";
import rehypeKatex from "rehype-katex";
import { visit } from "unist-util-visit";
import type { Root as MdastRoot, Link as MdastLink, Node } from "mdast";
import {
  getAllProjects,
  getAllResearch,
  getAllSkills,
  getAllWriting,
  getCatalogMap,
  loadAssetLock,
} from "../src/content/loader";
import { ALLOWED_DIRECTIVES } from "../src/content/directives";
import { EXPERIENCE_REGISTRY } from "../src/experiences/registry";

const LEAK_PATTERNS: { name: string; regex: RegExp }[] = [
  { name: "Local home path", regex: /\/Users\/[a-zA-Z0-9._-]+\// },
  { name: "Private knowledge-base path", regex: /\braw\/(imessage|voice-memos|apple-notes|google-takeout)\// },
  { name: "Private key block", regex: /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  { name: "Generic API token", regex: /\b(sk-[a-zA-Z0-9]{20,}|ghp_[a-zA-Z0-9]{20,})\b/ },
];

interface DirectiveNode extends Node {
  type: "containerDirective" | "leafDirective" | "textDirective";
  name: string;
  attributes?: Record<string, string | null | undefined>;
}

async function validateMarkdownBody(
  sourceId: string,
  body: string,
  catalog: Record<string, unknown>,
  assetIds: Set<string>,
  errors: string[],
) {
  for (const leak of LEAK_PATTERNS) {
    if (leak.regex.test(body)) {
      errors.push(`[${sourceId}] Potential privacy/secret leak matched: ${leak.name}`);
    }
  }

  const processor = unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkMath)
    .use(remarkDirective)
    .use(() => (tree: MdastRoot) => {
      visit(tree, (node) => {
        if (
          node.type === "containerDirective" ||
          node.type === "leafDirective" ||
          node.type === "textDirective"
        ) {
          const d = node as unknown as DirectiveNode;
          if (!ALLOWED_DIRECTIVES.has(d.name)) {
            errors.push(`[${sourceId}] Unknown directive ":${d.name}"`);
            return;
          }
          const attrs = d.attributes ?? {};
          if (d.name === "experience") {
            if (!attrs.id || !EXPERIENCE_REGISTRY[attrs.id]) {
              errors.push(`[${sourceId}] Unknown experience id "${attrs.id ?? ""}"`);
            }
          }
          if (d.name === "media") {
            if (!attrs.asset || !assetIds.has(attrs.asset)) {
              errors.push(`[${sourceId}] Unknown asset id "${attrs.asset ?? ""}" in ::media`);
            }
          }
          if (d.name === "figure" && !attrs.src) {
            errors.push(`[${sourceId}] ::figure directive missing required "src" attribute`);
          }
        }

        if (node.type === "link") {
          const link = node as MdastLink;
          if (link.url.startsWith("ref:")) {
            const targetId = link.url.slice(4).split("#")[0];
            if (!catalog[targetId]) {
              errors.push(`[${sourceId}] Broken internal cross-reference "${link.url}"`);
            }
          }
        }
      });
    })
    .use(remarkRehype, { allowDangerousHtml: false })
    .use(rehypeKatex, {
      output: "htmlAndMathml",
      strict: "warn",
      trust: false,
    });

  try {
    const mdast = processor.parse(body);
    const messages: { message: string }[] = [];
    const file = {
      message(reason: string) {
        messages.push({ message: reason });
      },
    };
    await processor.run(mdast, file as never);
    for (const msg of messages) {
      errors.push(`[${sourceId}] KaTeX diagnostic: ${msg.message}`);
    }
  } catch (err) {
    errors.push(
      `[${sourceId}] Markdown/KaTeX compilation error: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

async function main() {
  const errors: string[] = [];

  const assetLock = loadAssetLock();
  const assetIds = new Set(Object.keys(assetLock.assets));

  const research = getAllResearch({ includeDrafts: true });
  const writing = getAllWriting({ includeDrafts: true });
  const projects = getAllProjects({ includeDrafts: true });
  const skills = getAllSkills({ includeDrafts: true });
  const catalog = getCatalogMap({ includeDrafts: true });

  for (const item of research) {
    for (const rel of item.related) {
      if (!catalog[rel]) {
        errors.push(`[${item.id}] Broken related reference "${rel}"`);
      }
    }
    if (item.experienceId && !EXPERIENCE_REGISTRY[item.experienceId]) {
      errors.push(`[${item.id}] Unknown experienceId "${item.experienceId}"`);
    }
    for (const key of ["pdfAsset", "videoAsset", "audioAsset"] as const) {
      const val = item[key];
      if (val && !assetIds.has(val)) {
        errors.push(`[${item.id}] Missing asset "${val}" in assets.lock.json (${key})`);
      }
    }
    if (item.abstract) {
      for (const match of item.abstract.matchAll(/\$([^$\n]+?)\$/g)) {
        try {
          katex.renderToString(match[1], {
            displayMode: false,
            output: "htmlAndMathml",
            strict: "warn",
            throwOnError: true,
            trust: false,
          });
        } catch (err) {
          errors.push(
            `[${item.id}] Abstract KaTeX error in "$${match[1]}$": ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }
    }
    await validateMarkdownBody(item.id, item.body, catalog, assetIds, errors);
  }

  for (const item of writing) {
    for (const rel of item.related) {
      if (!catalog[rel]) {
        errors.push(`[${item.id}] Broken related reference "${rel}"`);
      }
    }
    await validateMarkdownBody(item.id, item.body, catalog, assetIds, errors);
  }

  for (const item of projects) {
    for (const rel of item.related) {
      if (!catalog[rel]) {
        errors.push(`[${item.id}] Broken related reference "${rel}"`);
      }
    }
    await validateMarkdownBody(item.id, item.body, catalog, assetIds, errors);
  }

  for (const item of skills) {
    await validateMarkdownBody(item.id, item.body, catalog, assetIds, errors);
  }

  // Ensure no accidental MDX files crept back in
  const contentRoot = path.join(process.cwd(), "content");
  if (fs.existsSync(contentRoot)) {
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith(".mdx")) {
          errors.push(`MDX file not allowed (${path.relative(process.cwd(), full)}). Use plain .md + directives or TSX in src/experiences/.`);
        }
      }
    };
    walk(contentRoot);
  }

  if (errors.length > 0) {
    console.error("Content validation failed:\n");
    for (const err of errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  console.log(
    `✓ Validated ${research.length} research, ${writing.length} writing, ${projects.length} projects, ${skills.length} skills, ${assetIds.size} locked assets.`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
