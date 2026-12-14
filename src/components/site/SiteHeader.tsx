"use client";

import Link from "next/link";
import type { Route } from "next";
import { usePathname } from "next/navigation";
import { SITE } from "@/content/site";
import type { ContentSummary } from "@/content/schemas";
import { CommandPalette } from "@/components/ui/CommandPalette";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

const NAV_ITEMS: { label: string; href: Route }[] = [
  { label: "Research", href: "/research" },
  { label: "Writing", href: "/writing" },
  { label: "Projects", href: "/projects" },
  { label: "Skills", href: "/skills" },
  { label: "Lab", href: "/lab" },
];

export function SiteHeader({
  searchItems,
}: {
  searchItems: ContentSummary[];
}) {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-40 border-b border-rule bg-paper/90 backdrop-blur-sm">
      <div className="mx-auto flex h-14 w-full max-w-5xl items-center justify-between gap-4 px-6">
        <div className="flex items-center gap-4 md:gap-7">
          <Link
            href="/"
            className="font-serif text-base font-semibold tracking-tight text-ink transition-colors hover:text-accent"
          >
            {SITE.name}
          </Link>

          <nav
            aria-label="Primary"
            className="hidden items-center gap-3 sm:flex md:gap-5"
          >
            {NAV_ITEMS.map((item) => {
              const active =
                pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`font-sans text-sm transition-colors ${
                    active
                      ? "font-medium text-ink"
                      : "text-muted hover:text-ink"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2">
          <CommandPalette items={searchItems} />
          <ThemeToggle />
        </div>
      </div>

      {/* Compact mobile nav strip */}
      <nav
        aria-label="Mobile primary"
        className="flex items-center gap-5 overflow-x-auto border-t border-rule px-6 py-2 sm:hidden"
      >
        {NAV_ITEMS.map((item) => {
          const active =
            pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`shrink-0 font-sans text-xs transition-colors ${
                active ? "font-medium text-ink" : "text-muted hover:text-ink"
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
