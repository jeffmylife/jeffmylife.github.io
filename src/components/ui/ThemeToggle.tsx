"use client";

import { Moon, Sun } from "lucide-react";

export function ThemeToggle() {
  function toggle() {
    const isDark = document.documentElement.classList.toggle("dark");
    try {
      localStorage.setItem("theme", isDark ? "dark" : "light");
    } catch {
      // Ignore storage errors in restricted environments
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label="Toggle color theme"
      className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-transparent text-muted transition-colors hover:border-rule hover:bg-surface hover:text-ink cursor-pointer"
    >
      <Moon className="h-4 w-4 dark:hidden" strokeWidth={1.75} />
      <Sun className="hidden h-4 w-4 dark:block" strokeWidth={1.75} />
    </button>
  );
}
