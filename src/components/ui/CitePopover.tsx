"use client";

import { Popover } from "@base-ui/react/popover";
import { Quote } from "lucide-react";
import { CopyButton } from "./CopyButton";

interface CitePopoverProps {
  bibtex: string;
  plainCitation: string;
}

export function CitePopover({ bibtex, plainCitation }: CitePopoverProps) {
  return (
    <Popover.Root>
      <Popover.Trigger className="inline-flex items-center gap-1.5 rounded border border-rule bg-surface px-2.5 py-1 font-mono text-xs text-ink transition-colors hover:border-rule-strong hover:bg-surface-raised cursor-pointer">
        <Quote className="h-3.5 w-3.5 text-muted" strokeWidth={1.75} />
        <span>Cite</span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner sideOffset={8} align="start" collisionPadding={16}>
          <Popover.Popup className="z-50 w-[min(92vw,32rem)] rounded-md border border-rule bg-surface-raised p-4 shadow-card outline-none transition-opacity duration-150 data-[starting-style]:opacity-0 data-[ending-style]:opacity-0">
            <div className="space-y-4">
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="font-mono text-[11px] uppercase tracking-wider text-subtle">
                    Citation
                  </span>
                  <CopyButton text={plainCitation} label="Copy text" />
                </div>
                <p className="rounded border border-rule bg-surface p-2.5 font-serif text-sm leading-relaxed text-ink">
                  {plainCitation}
                </p>
              </div>
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="font-mono text-[11px] uppercase tracking-wider text-subtle">
                    BibTeX
                  </span>
                  <CopyButton text={bibtex} label="Copy BibTeX" />
                </div>
                <pre className="overflow-x-auto rounded border border-rule bg-surface p-2.5 font-mono text-xs leading-relaxed text-muted">
                  <code>{bibtex}</code>
                </pre>
              </div>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
