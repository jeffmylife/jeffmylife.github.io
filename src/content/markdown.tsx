import React from "react";
import { cacheLife } from "next/cache";
import { Fragment, jsx, jsxs } from "react/jsx-runtime";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import remarkDirective from "remark-directive";
import remarkRehype from "remark-rehype";
import rehypeSlug from "rehype-slug";
import rehypeKatex from "rehype-katex";
import rehypeShiki from "@shikijs/rehype";
import { toJsxRuntime, type Components } from "hast-util-to-jsx-runtime";
import { visit } from "unist-util-visit";
import type { Root as MdastRoot, Node } from "mdast";
import type { Root as HastRoot, Element } from "hast";
import { ALLOWED_DIRECTIVES } from "./directives";
import { getCatalogMap } from "./loader";
import type { ContentSummary } from "./schemas";
import {
  ExperienceEmbed,
  Figure,
  MediaBlock,
  Sidenote,
  TheoremBox,
  type TheoremKind,
} from "@/components/editorial/Primitives";
import { PreviewLink } from "@/components/ui/PreviewLink";

export interface TocHeading {
  id: string;
  text: string;
  depth: 2 | 3;
}

export { ALLOWED_DIRECTIVES };

interface DirectiveNode extends Node {
  type: "containerDirective" | "leafDirective" | "textDirective";
  name: string;
  attributes?: Record<string, string | null | undefined>;
  data?: {
    hName?: string;
    hProperties?: Record<string, string | number | boolean | null | undefined>;
  };
}

function remarkValidateAndTransformDirectives() {
  return (tree: MdastRoot) => {
    visit(tree, (node) => {
      if (
        node.type === "containerDirective" ||
        node.type === "leafDirective" ||
        node.type === "textDirective"
      ) {
        const d = node as unknown as DirectiveNode;
        if (!ALLOWED_DIRECTIVES.has(d.name)) {
          throw new Error(
            `Unknown Markdown directive ":${d.name}". Allowed directives: ${[
              ...ALLOWED_DIRECTIVES,
            ].join(", ")}`,
          );
        }

        const attrs = d.attributes ?? {};
        const data = (d.data ??= {});

        if (
          d.name === "theorem" ||
          d.name === "lemma" ||
          d.name === "definition" ||
          d.name === "proposition" ||
          d.name === "claim" ||
          d.name === "proof" ||
          d.name === "callout"
        ) {
          data.hName = "x-theorem";
          data.hProperties = {
            kind: d.name,
            title: attrs.title ?? undefined,
            id: attrs.id ?? undefined,
          };
          return;
        }

        if (d.name === "sidenote") {
          data.hName = "x-sidenote";
          data.hProperties = {
            label: attrs.label ?? undefined,
          };
          return;
        }

        if (d.name === "figure") {
          if (!attrs.src) {
            throw new Error(`Directive "::figure" requires a "src" attribute.`);
          }
          data.hName = "x-figure";
          data.hProperties = {
            src: attrs.src,
            alt: attrs.alt ?? attrs.caption ?? "Figure",
            caption: attrs.caption ?? undefined,
            width: attrs.width ?? "text",
          };
          return;
        }

        if (d.name === "experience") {
          if (!attrs.id) {
            throw new Error(`Directive "::experience" requires an "id" attribute.`);
          }
          data.hName = "x-experience";
          data.hProperties = {
            id: attrs.id,
            width: attrs.width ?? "wide",
          };
          return;
        }

        if (d.name === "media") {
          if (!attrs.asset) {
            throw new Error(`Directive "::media" requires an "asset" attribute.`);
          }
          data.hName = "x-media";
          data.hProperties = {
            assetId: attrs.asset,
            caption: attrs.caption ?? undefined,
          };
        }
      }
    });
  };
}

function extractText(node: Element): string {
  let out = "";
  for (const child of node.children) {
    if (child.type === "text") out += child.value;
    else if (child.type === "element") out += extractText(child);
  }
  return out.trim();
}

function extractToc(tree: HastRoot): TocHeading[] {
  const headings: TocHeading[] = [];
  visit(tree, "element", (node: Element) => {
    if (node.tagName === "h2" || node.tagName === "h3") {
      const id = String(node.properties?.id ?? "");
      const text = extractText(node);
      if (id && text) {
        headings.push({
          id,
          text,
          depth: node.tagName === "h2" ? 2 : 3,
        });
      }
    }
  });
  return headings;
}

export async function compileMarkdown(
  source: string,
  catalog?: Record<string, ContentSummary>,
): Promise<{
  content: React.ReactElement;
  toc: TocHeading[];
}> {
  "use cache";
  cacheLife("max");

  const catalogMap = catalog ?? getCatalogMap();

  const processor = unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkMath)
    .use(remarkDirective)
    .use(remarkValidateAndTransformDirectives)
    .use(remarkRehype, { allowDangerousHtml: false })
    .use(rehypeSlug)
    .use(rehypeKatex, {
      output: "htmlAndMathml",
      strict: "warn",
      trust: false,
    })
    .use(rehypeShiki, {
      themes: {
        light: "github-light-default",
        dark: "github-dark-default",
      },
      defaultColor: false,
    });

  const mdast = processor.parse(source);
  const hast = (await processor.run(mdast)) as HastRoot;
  const toc = extractToc(hast);

  const content = toJsxRuntime(hast, {
    Fragment,
    jsx,
    jsxs,
    components: {
      a: (props: React.ComponentPropsWithoutRef<"a">) => {
        const href = props.href ?? "";
        if (href.startsWith("ref:")) {
          const raw = href.slice(4);
          const [targetId, hash] = raw.split("#");
          const item = catalogMap[targetId];
          if (item) {
            return (
              <PreviewLink item={item} hash={hash}>
                {props.children}
              </PreviewLink>
            );
          }
        }
        const isExternal = /^https?:\/\//.test(href);
        return (
          <a
            {...props}
            target={isExternal ? "_blank" : undefined}
            rel={isExternal ? "noopener noreferrer" : undefined}
          />
        );
      },
      "x-theorem": (props: {
        kind?: TheoremKind;
        title?: string;
        id?: string;
        children?: React.ReactNode;
      }) => (
        <TheoremBox kind={props.kind} title={props.title} id={props.id}>
          {props.children}
        </TheoremBox>
      ),
      "x-sidenote": (props: { label?: string; children?: React.ReactNode }) => (
        <Sidenote label={props.label}>{props.children}</Sidenote>
      ),
      "x-figure": (props: {
        src?: string;
        alt?: string;
        caption?: string;
        width?: "text" | "wide" | "full";
      }) => (
        <Figure
          src={props.src ?? ""}
          alt={props.alt ?? "Figure"}
          caption={props.caption}
          width={props.width}
        />
      ),
      "x-experience": (props: {
        id?: string;
        width?: "text" | "wide" | "full";
      }) => <ExperienceEmbed id={props.id ?? ""} width={props.width} />,
      "x-media": (props: { assetId?: string; caption?: string }) => (
        <MediaBlock assetId={props.assetId ?? ""} caption={props.caption} />
      ),
    } as Partial<Components>,
  });

  return { content, toc };
}
