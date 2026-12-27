# jeffreylemoine.com

Personal research press, engineering hub, and Agent Skills catalog for Jeffrey Lemoine.

- **Stack:** Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS v4 (locked semantic tokens) · `@base-ui/react` · `motion` · `unified` + `KaTeX` + `Shiki` + `Zod`
- **Hosting:** Cloudflare Workers static assets (`wrangler.jsonc`). `pnpm ship` checks, builds plain files into `dist/` and deploys them. Heavy assets go to Cloudflare R2 (`assets.lock.json`)
- **Archived legacy site:** Preserved on `master`

## Workflow

```bash
# Scaffold new content (creates draft: true)
pnpm new paper my-new-paper "My New Paper"
pnpm new essay my-essay "My Essay"
pnpm new note quick-thought "Quick Thought"
pnpm new project my-project "My Project"
pnpm new skill my-skill "My Skill"

# Full verification gate (Zod + KaTeX + ref graph + leak scan + typecheck + lint + build)
pnpm check

# Check, build and deploy to Cloudflare
pnpm ship

# Local dev (includes drafts & /specimen)
pnpm dev

# Rebuild the affected game after Zig edits and test all WASM experiences
pnpm wasm:fps
pnpm wasm:vespers
pnpm test:wasm

# Package Ashen Vespers for offline use
pnpm vespers:standalone
```

See [Soft Breach](./wasm/jello-fps/README.md) for controls, engine layout, and the procedural score.

See [Ashen Vespers](./wasm/vespers/README.md) for the 3D duel, controls, art sources and offline build.

See [AGENTS.md](./AGENTS.md) and [DESIGN.md](./DESIGN.md) for architecture and design-system guardrails.
