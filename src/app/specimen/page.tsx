import type { Metadata } from "next";
import { ArticleLayout } from "@/components/editorial/ArticleLayout";
import { CitePopover } from "@/components/ui/CitePopover";
import { CopyButton } from "@/components/ui/CopyButton";
import { compileMarkdown } from "@/content/markdown";
import { getCatalogMap } from "@/content/loader";

export const metadata: Metadata = {
  title: "Design Specimen",
  description:
    "Living reference of editorial typography, locked design tokens, math, code, directives, and Base UI primitives.",
  robots: { index: false, follow: false },
};

const SPECIMEN_MARKDOWN = `
## Typography and reading measure

Good editorial interfaces disappear behind the argument. Body copy is set in **Source Serif 4** at a 65–72 character measure, while interface controls use **Geist Sans** and technical annotations use **Geist Mono**. Inline cross-references like [Free Above, Sufficient Below](ref:research/free-above-sufficient-below) reveal Gwern-style hover previews on pointer hover via Base UI's \`PreviewCard\`.

:::sidenote{label="Margin note"}
On desktop viewports (≥1120px), sidenotes float cleanly into the right margin track. On mobile, they stay inline with a quiet vertical rule.
:::

## Formal environments and mathematics

:::theorem{id="spec-thm" title="Fibonacci conflict bound"}
For any unate cascade $f$ of arity $m$, the maximum critical local observation conflict size satisfies $H(f) \\le F_{m+2}$ and obeys the exact weight identity:

$$
H(f) = 1 + \\min W.
$$
:::

:::proof{title="Dual construction"}
Restricting an outer disjunction forces negative rows to fix the leading coordinate, allowing induction on the inner cascade $g$.
:::

## Dual-theme syntax highlighting

\`\`\`ts
export function validateObservationBoundary<T>(
  state: T,
  observe: (s: T) => string,
  verdict: (s: T) => "allow" | "deny",
) {
  return { key: observe(state), decision: verdict(state) };
}
\`\`\`

## Interactive TSX experiences

Interactive models live in \`src/experiences/\` as ordinary TypeScript/React modules and embed cleanly via \`::experience{id="..."}\`:

::experience{id="action-waist-simulator" width="wide"}
`;

const TOKENS = [
  { name: "paper", cls: "bg-paper border-rule" },
  { name: "surface", cls: "bg-surface border-rule" },
  { name: "surface-raised", cls: "bg-surface-raised border-rule" },
  { name: "ink", cls: "bg-ink border-ink" },
  { name: "muted", cls: "bg-muted border-muted" },
  { name: "accent", cls: "bg-accent border-accent" },
  { name: "accent-soft", cls: "bg-accent-soft border-rule" },
  { name: "signal", cls: "bg-signal border-signal" },
  { name: "ok", cls: "bg-ok border-ok" },
];

export default async function SpecimenPage() {
  const catalog = getCatalogMap();
  const { content, toc } = await compileMarkdown(SPECIMEN_MARKDOWN, catalog);

  return (
    <ArticleLayout
      toc={toc}
      header={
        <header className="border-b border-rule pb-8">
          <div className="font-mono text-xs uppercase tracking-wider text-subtle">
            Design System · Living Visual Reference
          </div>
          <h1 className="mt-2 font-serif text-4xl font-semibold tracking-tight text-ink">
            Editorial Specimen
          </h1>
          <p className="mt-3 font-sans text-sm leading-relaxed text-muted">
            Every semantic color token, typography scale, Markdown directive,
            KaTeX block, Shiki code block, and Base UI primitive in one place.
            Toggle light/dark mode in the header to verify both palettes.
          </p>

          <div className="mt-6 grid grid-cols-3 gap-2 sm:grid-cols-5">
            {TOKENS.map((t) => (
              <div
                key={t.name}
                className="rounded-sm border border-rule bg-surface/50 p-2"
              >
                <div className={`h-7 w-full rounded-[2px] border ${t.cls}`} />
                <div className="mt-1.5 font-mono text-[10px] text-muted">
                  {t.name}
                </div>
              </div>
            ))}
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-2">
            <CitePopover
              bibtex={`@misc{specimen2026,\n  title = {Editorial Specimen},\n  author = {Lemoine, Jeffrey},\n  year = {2026}\n}`}
              plainCitation="Lemoine, J. (2026). Editorial Specimen. jeffreylemoine.com/specimen"
            />
            <CopyButton text="pnpm check" label="Copy pnpm check" />
          </div>
        </header>
      }
    >
      {content}
    </ArticleLayout>
  );
}
