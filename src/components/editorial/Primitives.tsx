import type { ReactNode } from "react";
import Link from "next/link";
import type { Route } from "next";
import { ArrowUpRight, FileText } from "lucide-react";
import { getExperience } from "@/experiences/registry";
import { resolveAsset } from "@/content/loader";
import type { ContentSummary } from "@/content/schemas";

export type TheoremKind =
  | "theorem"
  | "lemma"
  | "definition"
  | "proposition"
  | "claim"
  | "proof"
  | "callout";

const THEOREM_LABELS: Record<TheoremKind, string> = {
  theorem: "Theorem",
  lemma: "Lemma",
  definition: "Definition",
  proposition: "Proposition",
  claim: "Claim",
  proof: "Proof Sketch",
  callout: "Note",
};

export function TheoremBox({
  kind = "callout",
  title,
  id,
  children,
}: {
  kind?: TheoremKind;
  title?: string;
  id?: string;
  children: ReactNode;
}) {
  const isProof = kind === "proof";
  const isMathEnv =
    kind === "theorem" ||
    kind === "lemma" ||
    kind === "definition" ||
    kind === "proposition" ||
    kind === "claim";

  return (
    <aside
      id={id}
      className={`my-7 rounded-sm border px-5 py-4 scroll-mt-20 ${
        isProof
          ? "border-rule bg-paper"
          : isMathEnv
            ? "border-rule-strong bg-surface"
            : "border-rule bg-surface/70"
      }`}
    >
      <div className="mb-2 flex items-baseline gap-2">
        <span
          className={`font-mono text-[11px] font-semibold uppercase tracking-wider ${
            isMathEnv ? "text-signal" : "text-accent"
          }`}
        >
          {THEOREM_LABELS[kind]}
        </span>
        {title && (
          <span className="font-serif text-base font-semibold text-ink">
            {title}
          </span>
        )}
      </div>
      <div className="font-serif text-[1.03rem] leading-relaxed text-ink [&>p:last-child]:mb-0">
        {children}
      </div>
    </aside>
  );
}

export function Sidenote({
  label,
  children,
}: {
  label?: string;
  children: ReactNode;
}) {
  return (
    <aside className="sidenote-margin my-5 rounded-sm border-l-2 border-rule-strong bg-surface/60 px-3.5 py-2.5 lg:my-0 lg:rounded-none lg:border-l lg:border-rule lg:bg-transparent lg:py-0.5 lg:pl-3.5 lg:pr-0">
      {label && (
        <span className="mr-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-subtle">
          {label}
        </span>
      )}
      <span className="[&>p]:inline [&>p]:m-0">{children}</span>
    </aside>
  );
}

export function Figure({
  src,
  alt,
  caption,
  width = "text",
}: {
  src: string;
  alt: string;
  caption?: string;
  width?: "text" | "wide" | "full";
}) {
  const breakout =
    width === "full"
      ? "breakout-full"
      : width === "wide"
        ? "breakout-wide"
        : "";

  return (
    <figure className={`my-8 ${breakout}`}>
      <div className="overflow-hidden rounded-sm border border-rule bg-surface p-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={alt}
          loading="lazy"
          className="h-auto w-full rounded-[2px]"
        />
      </div>
      {caption && (
        <figcaption className="mt-2.5 font-sans text-xs leading-relaxed text-muted">
          {caption}
        </figcaption>
      )}
    </figure>
  );
}

export function ExperienceEmbed({
  id,
  width = "wide",
}: {
  id: string;
  width?: "text" | "wide" | "full";
}) {
  const entry = getExperience(id);
  const breakout =
    width === "full"
      ? "breakout-full"
      : width === "wide"
        ? "breakout-wide"
        : "";

  if (!entry) {
    return (
      <div className="my-6 rounded border border-signal/40 bg-signal-soft p-4 font-mono text-xs text-signal">
        Unknown experience: <code>{id}</code>
      </div>
    );
  }

  const Component = entry.Component;
  return (
    <div className={breakout}>
      <Component />
    </div>
  );
}

export function MediaBlock({
  assetId,
  caption,
}: {
  assetId: string;
  caption?: string;
}) {
  const asset = resolveAsset(assetId);
  if (!asset) {
    return (
      <div className="my-6 rounded border border-rule bg-surface p-4 font-mono text-xs text-muted">
        Asset <code>{assetId}</code> not yet uploaded to <code>assets.lock.json</code>.
      </div>
    );
  }

  if (asset.mime.startsWith("video/")) {
    return (
      <figure className="my-8 breakout-wide">
        <video
          controls
          preload="metadata"
          poster={asset.poster}
          className="w-full rounded-sm border border-rule bg-ink"
        >
          <source src={asset.url} type={asset.mime} />
        </video>
        {(caption || asset.label) && (
          <figcaption className="mt-2 font-sans text-xs text-muted">
            {caption || asset.label}
          </figcaption>
        )}
      </figure>
    );
  }

  if (asset.mime.startsWith("audio/")) {
    return (
      <figure className="my-7 rounded-sm border border-rule bg-surface p-4">
        <audio controls preload="metadata" className="w-full">
          <source src={asset.url} type={asset.mime} />
        </audio>
        {(caption || asset.label) && (
          <figcaption className="mt-2 font-sans text-xs text-muted">
            {caption || asset.label}
          </figcaption>
        )}
      </figure>
    );
  }

  return (
    <a
      href={asset.url}
      target="_blank"
      rel="noopener noreferrer"
      className="my-6 flex items-center justify-between rounded-sm border border-rule bg-surface px-4 py-3 no-underline transition-colors hover:border-rule-strong hover:bg-surface-raised"
    >
      <span className="flex items-center gap-2.5 font-sans text-sm text-ink">
        <FileText className="h-4 w-4 text-accent" strokeWidth={1.75} />
        <span>{caption || asset.label || assetId}</span>
      </span>
      <ArrowUpRight className="h-4 w-4 text-muted" />
    </a>
  );
}

export function RelatedWorks({ items }: { items: ContentSummary[] }) {
  if (items.length === 0) return null;

  return (
    <section className="mt-16 border-t border-rule pt-8">
      <h2 className="font-mono text-xs font-medium uppercase tracking-wider text-subtle">
        Connected Works
      </h2>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {items.map((item) => (
          <Link
            key={item.id}
            href={item.href as Route}
            className="group rounded-sm border border-rule bg-surface/50 p-4 transition-colors hover:border-rule-strong hover:bg-surface"
          >
            <div className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-wider text-subtle">
              <span>{item.badge}</span>
              {item.date && <span>{item.date}</span>}
            </div>
            <div className="mt-1 font-serif text-base font-semibold text-ink group-hover:text-accent transition-colors">
              {item.title}
            </div>
            <p className="mt-1 font-sans text-xs leading-relaxed text-muted line-clamp-2">
              {item.summary}
            </p>
          </Link>
        ))}
      </div>
    </section>
  );
}
