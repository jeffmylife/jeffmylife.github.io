---
name: sanitized-public-export
title: "Sanitized Public Export"
description: "Safely promote explicitly approved research notes, essays, or skills from a private knowledge base into a public website repository."
category: publishing
version: "1.0.0"
updated: "2026-12-13"
tags:
  - publishing
  - knowledge-base
  - skills
featured: true
draft: false
---

## Security invariant

The public website repository must **never** mount, submodule, symlink, or read directly from a private knowledge base. Publishing is strictly one-way, explicit, and reviewable as a pull request.

## Procedure

1. **Verify explicit approval.** Confirm the source artifact is intentionally selected for public release (never bulk-export folders).
2. **Strip private context:**
   - Remove internal wiki backlinks, local filesystem paths, personal contact details, private customer/employer identifiers, and unpublished draft notes.
   - Rewrite approved internal references to validated `ref:<collection>/<slug>` links.
3. **Offload heavy binaries.** Upload PDFs, audio, or video assets to public object storage (e.g., Cloudflare R2) under versioned keys and register them in `assets.lock.json` instead of committing multi-megabyte binaries to Git.
4. **Run the full verification gate:**
   ```bash
   pnpm check
   ```
   Verify schema compliance, math compilation, static build output, and link integrity before pushing.
5. **Review via preview deploy.** Open a branch/PR and inspect the rendered Vercel preview URL before merging to `main`.
