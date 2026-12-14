"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

interface CopyButtonProps {
  text: string;
  label?: string;
  copiedLabel?: string;
  className?: string;
}

export function CopyButton({
  text,
  label = "Copy",
  copiedLabel = "Copied",
  className = "",
}: CopyButtonProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be unavailable in insecure contexts
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      className={`inline-flex items-center gap-1.5 rounded border border-rule bg-surface px-2.5 py-1 font-mono text-xs text-muted transition-colors hover:border-rule-strong hover:text-ink cursor-pointer ${className}`}
    >
      {copied ? (
        <>
          <Check className="h-3.5 w-3.5 text-ok" strokeWidth={2} />
          <span className="text-ok">{copiedLabel}</span>
        </>
      ) : (
        <>
          <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
          <span>{label}</span>
        </>
      )}
    </button>
  );
}
