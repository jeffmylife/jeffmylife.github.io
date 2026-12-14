"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import type { Route } from "next";
import { PreviewCard } from "@base-ui/react/preview-card";
import type { ContentSummary } from "@/content/schemas";

interface PreviewLinkProps {
  item: ContentSummary;
  children: ReactNode;
  hash?: string;
}

export function PreviewLink({ item, children, hash }: PreviewLinkProps) {
  const href = (hash ? `${item.href}#${hash}` : item.href) as Route;

  return (
    <PreviewCard.Root>
      <PreviewCard.Trigger
        delay={260}
        closeDelay={120}
        render={
          <Link
            href={href}
            className="text-accent underline decoration-accent/40 underline-offset-[0.22em] transition-colors hover:decoration-accent"
          />
        }
      >
        {children}
      </PreviewCard.Trigger>
      <PreviewCard.Portal>
        <PreviewCard.Positioner sideOffset={8} collisionPadding={16}>
          <PreviewCard.Popup className="z-50 w-80 rounded-md border border-rule bg-surface-raised p-4 shadow-card outline-none transition-opacity duration-150 data-[starting-style]:opacity-0 data-[ending-style]:opacity-0">
            <div className="mb-1.5 flex items-center justify-between gap-2 font-mono text-[11px] uppercase tracking-wider text-subtle">
              <span>{item.badge}</span>
              {item.date && <span>{item.date}</span>}
            </div>
            <div className="font-serif text-base font-semibold leading-snug text-ink">
              {item.title}
            </div>
            <p className="mt-1.5 font-sans text-xs leading-relaxed text-muted line-clamp-3">
              {item.summary}
            </p>
          </PreviewCard.Popup>
        </PreviewCard.Positioner>
      </PreviewCard.Portal>
    </PreviewCard.Root>
  );
}
