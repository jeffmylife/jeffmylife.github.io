---
name: sanitized-public-export
title: "Sanitized Public Export"
description: "Move an explicitly approved note, essay, or skill from a private knowledge base into a public website repository, stripped of private context and reviewed as a pull request."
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

The public website repository must **never** mount, submodule, symlink, or read directly from a private knowledge base. Publishing goes one way only, one approved piece at a time, and every change is reviewable as a pull request.

## Procedure

1. **Confirm explicit approval.** Make sure this specific piece was chosen for public release. Never export a whole folder.
2. **Strip private context:**
   - Remove internal wiki backlinks, local file paths, personal contact details, names or identifiers of private customers or employers (such as customer IDs or internal domains), and unpublished draft notes.
   - Turn approved internal references into validated `ref:<collection>/<slug>` links.
3. **Move heavy files out of Git.** Upload PDFs, audio, and video to public object storage (for example Cloudflare R2) under versioned keys, and register them in `assets.lock.json`.
4. **Run the full verification gate:**
   ```bash
   pnpm check
   ```
   This checks frontmatter schemas, math rendering, links, and the static build. Fix everything before you push.
5. **Review the preview deploy.** Open a branch and pull request, read the rendered Vercel preview, and only then merge to `main`.
