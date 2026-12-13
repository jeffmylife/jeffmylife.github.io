const links = [
  { label: "X", href: "https://x.com/jeffreylemoine" },
  { label: "GitHub", href: "https://github.com/jeffmylife" },
  { label: "LinkedIn", href: "https://www.linkedin.com/in/jeffreylemoine/" },
  {
    label: "Google Scholar",
    href: "https://scholar.google.com/citations?user=_BQzeWkAAAAJ&hl=en",
  },
];

export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-2xl flex-col justify-center px-6 py-24">
      <header className="space-y-4">
        <h1 className="text-3xl font-semibold tracking-tight">
          Jeffrey Lemoine
        </h1>
        <p className="text-base leading-relaxed text-neutral-600 dark:text-neutral-400">
          Writing, research, and software. New site in progress.
        </p>
      </header>

      <nav
        aria-label="Social links"
        className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-neutral-600 dark:text-neutral-400"
      >
        {links.map((link) => (
          <a
            key={link.label}
            href={link.href}
            target="_blank"
            rel="noopener noreferrer"
            className="underline decoration-neutral-300 underline-offset-4 transition-colors hover:text-neutral-900 hover:decoration-neutral-900 dark:decoration-neutral-700 dark:hover:text-neutral-100 dark:hover:decoration-neutral-100"
          >
            {link.label}
          </a>
        ))}
      </nav>
    </main>
  );
}
