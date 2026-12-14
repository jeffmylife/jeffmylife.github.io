# Design System — Contemporary Research Press

`jeffreylemoine.com` follows a calm, high-signal **Contemporary Research Press** aesthetic (Tufte margins + Distill interactive figures + Gwern hover previews + crisp software-builder restraint).

## Locked Semantic Tokens

Default Tailwind color and shadow palettes are intentionally cleared in `src/app/globals.css` (`--color-*: initial; --shadow-*: initial;`). Use only the semantic tokens:

- **Surfaces:** `bg-paper`, `bg-surface`, `bg-surface-raised`
- **Text:** `text-ink`, `text-muted`, `text-subtle`
- **Rules:** `border-rule`, `border-rule-strong`
- **Accents:** `text-accent` / `bg-accent-soft` (links & interactive emphasis), `text-signal` / `bg-signal-soft` (theorem labels & warnings), `text-ok` / `bg-ok-soft` (verified/passing states)
- **Typography:** `font-serif` (Source Serif 4 for essays, papers, headings), `font-sans` (Geist Sans for UI chrome & summaries), `font-mono` (Geist Mono for dates, badges, code, and metadata)

## Primitives

- **Interactive UI:** Build strictly on `@base-ui/react` (`Dialog`, `Popover`, `PreviewCard`, `Tabs`, `Tooltip`). Do not install styled component themes.
- **Editorial layout:** Use `ArticleLayout` (`src/components/editorial/ArticleLayout.tsx`) for papers, essays, projects, and skills.
- **Living reference:** Inspect `/specimen` in both light and dark mode whenever adding or modifying a visual primitive.

## Explicitly Forbidden Patterns

- No decorative gradients, mesh backgrounds, glassmorphism blobs, or glowing cards.
- No emojis in headings, nav items, badges, or metadata rows.
- No arbitrary hex colors (`bg-[#...]`) or arbitrary shadows outside `src/app/globals.css`.
- No gratuitous scroll-triggered fade-ins on prose; reserve `motion/react` for state transitions inside interactive explainers (`src/experiences/`).
- No generic hero copy ("Hi, I'm Jeffrey 👋").
