"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { Route } from "next";
import { Dialog } from "@base-ui/react/dialog";
import { ArrowRight, Search } from "lucide-react";
import type { ContentSummary } from "@/content/schemas";

interface CommandPaletteProps {
  items: ContentSummary[];
}

const STATIC_PAGES: ContentSummary[] = [
  {
    id: "page/play/emberwold",
    collection: "projects",
    slug: "",
    href: "/play/emberwold",
    title: "Wander Emberwold",
    summary: "An endless, half-asleep land to explore with a sword and a torch that listens.",
    badge: "game",
  },
  {
    id: "page/play/nocturne",
    collection: "projects",
    slug: "",
    href: "/play/nocturne",
    title: "Explore Nocturne",
    summary: "Wake eight lights in the moonlit ruins and carry them into the morning.",
    badge: "game",
  },
  {
    id: "page/play/vespers",
    collection: "projects",
    slug: "",
    href: "/play/vespers",
    title: "Play Ashen Vespers",
    summary: "A dark fantasy boss fight with elemental spells or a heavy broadsword.",
    badge: "game",
  },
  {
    id: "page/play",
    collection: "projects",
    slug: "",
    href: "/play",
    title: "Play Soft Breach",
    summary: "First-person trick shots with soft-body jellies, ricochets, portals and slow-motion replays.",
    badge: "game",
  },
  {
    id: "page/lab",
    collection: "projects",
    slug: "",
    href: "/lab",
    title: "Lab — The Action Waist",
    summary: "Interactive 3D particle field in WebAssembly (WASM) and WebGL2.",
    badge: "page",
  },
  {
    id: "page/home",
    collection: "writing",
    slug: "",
    href: "/",
    title: "Home",
    summary: "Curated hub — bio, active focus, flagship research, and recent notes.",
    badge: "page",
  },
  {
    id: "page/research",
    collection: "research",
    slug: "",
    href: "/research",
    title: "Research",
    summary: "Papers, working notes, formal proofs, and interactive explainers.",
    badge: "page",
  },
  {
    id: "page/writing",
    collection: "writing",
    slug: "",
    href: "/writing",
    title: "Writing",
    summary: "Essays and short notes on AI engineering, authorization, and building.",
    badge: "page",
  },
  {
    id: "page/projects",
    collection: "projects",
    slug: "",
    href: "/projects",
    title: "Projects & Companies",
    summary: "Companies, software systems, and open-source tools.",
    badge: "page",
  },
  {
    id: "page/skills",
    collection: "skills",
    slug: "",
    href: "/skills",
    title: "Skills & Knowledge System",
    summary: "Agent research workflow and copyable Agent Skills catalog.",
    badge: "page",
  },
];

export function CommandPalette({ items }: CommandPaletteProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const allEntries = useMemo(() => [...items, ...STATIC_PAGES], [items]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allEntries.slice(0, 10);
    return allEntries.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.badge.toLowerCase().includes(q),
    );
  }, [allEntries, query]);

  const clampedIndex = Math.min(activeIndex, Math.max(0, filtered.length - 1));

  function navigateTo(href: string) {
    setOpen(false);
    setQuery("");
    setActiveIndex(0);
    router.push(href as Route);
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          setQuery("");
          setActiveIndex(0);
        }
      }}
    >
      <Dialog.Trigger
        aria-label="Search site"
        className="inline-flex h-8 items-center gap-2 rounded-md border border-rule bg-surface px-2.5 font-mono text-xs text-muted transition-colors hover:border-rule-strong hover:text-ink cursor-pointer"
      >
        <Search className="h-3.5 w-3.5" strokeWidth={1.75} />
        <span className="hidden sm:inline">Search</span>
        <kbd className="hidden rounded border border-rule bg-paper px-1 py-0.5 text-[10px] text-subtle sm:inline">
          ⌘K
        </kbd>
      </Dialog.Trigger>

      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-ink/30 backdrop-blur-[1px] transition-opacity duration-150 data-[starting-style]:opacity-0 data-[ending-style]:opacity-0" />
        <Dialog.Popup className="fixed left-1/2 top-[16vh] z-50 w-[min(92vw,36rem)] -translate-x-1/2 overflow-hidden rounded-md border border-rule bg-surface-raised shadow-card outline-none transition-all duration-150 data-[starting-style]:scale-[0.98] data-[starting-style]:opacity-0 data-[ending-style]:scale-[0.98] data-[ending-style]:opacity-0">
          <Dialog.Title className="sr-only">Search site index</Dialog.Title>
          <div className="flex items-center gap-2.5 border-b border-rule px-4 py-3">
            <Search className="h-4 w-4 text-subtle" strokeWidth={1.75} />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActiveIndex(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setActiveIndex((i) => Math.min(filtered.length - 1, i + 1));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setActiveIndex((i) => Math.max(0, i - 1));
                } else if (e.key === "Enter" && filtered[clampedIndex]) {
                  e.preventDefault();
                  navigateTo(filtered[clampedIndex].href);
                }
              }}
              placeholder="Jump to a paper, essay, project, or skill…"
              className="w-full bg-transparent font-sans text-sm text-ink placeholder:text-subtle focus:outline-none"
            />
            <span className="font-mono text-[11px] text-subtle">ESC</span>
          </div>

          <div className="max-h-80 overflow-y-auto py-1.5">
            {filtered.length === 0 ? (
              <div className="px-4 py-8 text-center font-sans text-sm text-muted">
                No matching pages or works.
              </div>
            ) : (
              filtered.map((item, idx) => {
                const active = idx === clampedIndex;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => navigateTo(item.href)}
                    className={`flex w-full items-start justify-between gap-4 px-4 py-2.5 text-left transition-colors cursor-pointer ${
                      active ? "bg-surface" : "bg-transparent"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-serif text-[15px] font-medium text-ink">
                          {item.title}
                        </span>
                        <span className="shrink-0 font-mono text-[10px] uppercase tracking-wider text-subtle">
                          {item.badge}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate font-sans text-xs text-muted">
                        {item.summary}
                      </p>
                    </div>
                    <ArrowRight
                      className={`mt-1 h-3.5 w-3.5 shrink-0 transition-opacity ${
                        active ? "text-accent opacity-100" : "opacity-0"
                      }`}
                    />
                  </button>
                );
              })
            )}
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
