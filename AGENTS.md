# Website previews

- After every website change, build the staged site and keep a local preview server running so the user can immediately review the result. Run, in order:
  `python scripts/stage_site.py`, `node scripts/prerender-blog.cjs`, `python scripts/build_seo.py`, `python scripts/check_seo.py`.
- Serve only the staged `.site` directory, bound to `127.0.0.1`. Use port `8765` by default and reuse the existing preview server when available.
- Verify the changed page responds with the updated content and provide a clickable preview URL in the response. A Git push alone does not complete the preview requirement.
- On Windows, launch a background server with `Start-Process -WindowStyle Hidden` so it remains available after the command completes. Refresh `.site` after subsequent changes.

# SEO

- `docs/seo/README.md` is the SEO plan and rules. `scripts/check_seo.py` is a deployment gate: fix its errors rather than weakening it.
- `sitemap.xml` is generated; do not commit one. Shared JSON-LD entities (WebSite, Organization, Person) live in `scripts/build_seo.py`; pages carry only page-specific JSON-LD.
- Put `[no-lastmod]` in the message of commits that only make sitewide mechanical edits, so sitemap `lastmod` keeps tracking real content changes.
