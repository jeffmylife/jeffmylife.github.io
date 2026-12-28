<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Repository Architecture (`jeffreylemoine.com`)

This site is built to be **100% maintained by coding agents**. Follow these boundaries strictly:

- **No MDX.** Prose lives in plain Markdown (`content/{research,writing,projects,skills}/`) validated by Zod (`src/content/schemas.ts`) and compiled at build time via `src/content/markdown.tsx` (`unified` + `remark-math` + `rehype-katex` + `@shikijs/rehype` + `remark-directive`).
- **Allowed Markdown directives:** `:::theorem`, `:::lemma`, `:::definition`, `:::proposition`, `:::claim`, `:::proof`, `:::callout`, `:::sidenote`, `::figure{src="..."}`, `::experience{id="..."}`, `::media{asset="..."}`. Unknown directives fail validation.
- **Internal cross-references:** Use `[Title](ref:<collection>/<slug>)` (e.g. `ref:research/free-above-sufficient-below`) for validated links with hover preview cards.
- **Interactive experiences:** Build first-class React/TSX modules under `src/experiences/<id>/` and register them in `src/experiences/registry.ts`.
- **Heavy assets (PDFs, videos, audio):** Host on Cloudflare R2 and register entries in `assets.lock.json` rather than committing large binaries to Git.
- **Design rules:** Read `DESIGN.md` before changing any UI. Keep every page statically prerendered and avoid `new Date()` calls in Server Components.
- **Hosting:** The site is a static export (`output: "export"`) served by Cloudflare Workers static assets, where requests are free and unlimited. Keep it that way: no server actions, no request-time rendering, and no `main` or `run_worker_first` in `wrangler.jsonc`. Route handlers and metadata files need `export const dynamic = "force-static"`. Response headers live in `public/_headers`, because `headers`, `redirects` and `rewrites` in `next.config.ts` do nothing in an export. The build goes to `dist/`; `out/` holds standalone game builds.
- **Emberwold's live world:** `live/` is a second Worker with its own `live/wrangler.jsonc`, so the site stays plain files. Players connect to it by WebSocket. A `Room` (one copy of a land, 200 travellers, Wire v2) passes movement on, a `Beacon` merges distant firelight across all active copies of a land into a 32×32 logarithmic ember field, a `Region` keeps what was woken/grown plus the last 8 quiet-land echoes in SQLite, and one `Scribe` writes changed squares to Convex (`convex/`) once a minute at most. Browsers never talk to Convex. Keep it that way: Convex use must not grow with the number of players. `wire.ts`, `traces.ts`, and `snapshot.ts` are shared by the game and the Worker, so ship both when they change. Without the live world the game still works alone. The Convex project is `emberwold` in the `lemoine` team, with a hard limit of 4,000 calls a day; deploy it with `CONVEX_DEPLOYMENT=prod:knowing-basilisk-621` in an `--env-file`.
- **Emberwold's sculpted bodies:** Travellers and Shiba Inus are sculpted in code, not drawn in a 3D program. `scripts/emberwold/` shapes them, and `pnpm sculpt` bakes them to `public/emberwold/{wanderer,shiba}.bin`, which are committed. `rig.ts` holds the skeletons that both the sculptor and the game read, so run `pnpm sculpt` whenever it or a sculpture changes. `bodies.ts` loads and skins them; `travellers.ts` and `shiba.ts` hold the poses and materials.
- **Emberwold's Blood core:** `blood/emberwold-core/` holds the bare land, Wire v2 arc-knot codec, Tier-3 ember-field codec, and FNV-1a snapshot checksum in Blood, built to `public/wasm/emberwold-core.wasm`, which is committed so that nobody needs Blood to build the site. The TypeScript in `land.ts` (`raw`), `wire.ts`, and `snapshot.ts` must give exactly the same answers, since the game falls back to it: change both together, then run `pnpm wasm:emberwold` and `pnpm test:wasm`.
- **Privacy boundary:** Never reference, mount, or copy directly from private repositories (`knowledge-base`) without explicit sanitization.

## Commands

```bash
pnpm new <paper|working-note|essay|note|project|skill> <slug> ["Title"]
pnpm check        # content:validate + typecheck + lint + production build
pnpm ship         # pnpm check, then deploy to Cloudflare (pushing to main does not deploy)
pnpm dev          # local dev server (shows draft: true entries)
pnpm live         # Emberwold's live world on this machine, for pnpm dev to use
pnpm live:check   # test the running live world (also: node live/check.mjs crowd 100 15)
pnpm test:live    # test the live world's storage rules, with nothing running
pnpm live:ship    # deploy the live world
pnpm sculpt       # bake Emberwold's travellers and Shiba Inus (or just one: pnpm sculpt shiba)
pnpm test:blood   # test and lint the Blood core (needs Blood)
pnpm test:wasm    # check every wasm module, and that the Blood core agrees with the TypeScript
```

Always run `pnpm check` before committing or opening a PR.

<!-- BEGIN:convex-agent-rules -->

## This is NOT the Convex you know

<!-- prettier-ignore -->
This version of Convex may differ from your training data: APIs, conventions and
recommended components may all have changed. Before writing any Convex code,
read `node_modules/convex/docs/what-to-use-when.md` first, then the relevant
guide in `node_modules/convex/docs/`. They match the installed version.

<!-- prettier-ignore -->
If your user has no Convex account, `npx convex dev` runs a backend on this
machine only. To put the app online without an account, follow
`node_modules/convex/docs/auth.md`.

`npx convex dev` adds this block back if it's removed, so commit it with your
work.

<!-- To turn this off, run npx convex ai-files disable. -->
<!-- END:convex-agent-rules -->
