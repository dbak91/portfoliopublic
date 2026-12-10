# Baseline SEO audit, 7 November 2026

Evidence gathered before the SEO change, from the live site, the Azure resource and the repository on `main` at `811964d` (after PR #91).

## Live host and redirect probes

| Request | Result | Verdict |
| --- | --- | --- |
| `http://dbak91.co.uk/` | 301 → `https://dbak91.co.uk/` | OK |
| `https://www.dbak91.co.uk/` | **200** (duplicate host) | Fixed 7 Nov 2026: apex set as the Azure default domain, so it now returns 301 → `https://dbak91.co.uk/` |
| `http://www.dbak91.co.uk/` | 301 → `https://www.dbak91.co.uk/`, then 200 | Same fix |
| `https://delightful-mushroom-0604f1010.6.azurestaticapps.net/` | **200** (duplicate host) | Same fix: the default domain redirects the Azure host too |
| `https://dbak91.co.uk/index.html` | **200** (duplicate of `/`) | Fixed in this change: 301 → `/`, and all internal links now use `/` |
| `https://dbak91.co.uk/this-page-does-not-exist-xyz` | 404 (Azure's generic page) | Status was already correct; now serves a branded, noindex `404.html` |
| `https://dbak91.github.io/portfolio/` | 404 | OK (old GitHub Pages prefix is gone) |
| `https://dbak91.co.uk/robots.txt` | 200 `text/plain` | OK, but a group with no rules; now `Allow: /` |
| `https://dbak91.co.uk/sitemap.xml` | 200 `text/xml` | OK; was hand-maintained and missing some `lastmod` values |
| Response headers | HSTS `max-age=10886400; includeSubDomains`, nosniff, CSP | OK |

Azure (read-only): Static Web App `Dbak91App` (Standard), production branch `main`, custom domains `dbak91.co.uk` and `www.dbak91.co.uk`, both Ready, no default domain set. Google Search Console already has the verified domain property `sc-domain:dbak91.co.uk`.

## Page findings

| # | Finding | Evidence | Resolution |
| --- | --- | --- | --- |
| 1 | Home had two `<h1>` elements, one per view | Live DOM: "Websites. Useful apps. Clear advice." and "A website that works for you." | The detailed-view headline is now `h2.hero-title`, styled the same |
| 2 | Nav, logo and footer linked to `index.html` on every page | 70+ links in the repo | All now `/`, `/#projects` or `/#contact` |
| 3 | **Services enquiry form was broken** | It lacked the `.contact-feedback` element and `website` field that `assets/main.js` needs, so submit called `preventDefault()` and then threw: nothing was sent and no email draft opened | Replaced with the Home form (same Azure Function, validation and honeypot) |
| 4 | Blog post said prices are not published | "We do not publish fixed prices on our services page…" | Now states the published package prices and links to them |
| 5 | Blog post cited a Quora thread and spoke as "we" | Two Quora links; 30+ uses of "we/our" | Quora citation removed; the business is now "I" throughout |
| 6 | Blog post marked links to our own pages `nofollow` | `rel="noopener noreferrer nofollow"` on dbak91.co.uk links | The pre-renderer strips `nofollow` from internal links |
| 7 | Blog edits would be overwritten by the six-hourly sync | `sync-blog.cjs` rewrote every published snapshot | Snapshots with `"locked": true` are skipped |
| 8 | Project count contradiction | "five published projects" next to six listed projects | Six everywhere |
| 9 | No shared Organization/Person entities; Person named "Dbak91" on Home but "David Baker" on CV | JSON-LD on Home, Services and CV | One shared graph on every page, built in `build_seo.py` |
| 10 | Blog pages lacked `og:locale`, `og:image:alt` and Twitter tags; legal pages lacked Twitter tags and image alt | Page heads | Filled in; the check now requires them |
| 11 | Project pages were thin (about 150 words) and opened with the technology, not the problem | Word counts | Problem-first leads, who it helps, install steps, limitations and a Services link; new ColourIdentifier page |
| 12 | Heavy images | `logo.png` 327 KB shown at 160–288 px on Home; dog photos 678 KB and 1.18 MB; MySpace logo 1.1 MB; screenshots 190–400 KB | `logo-hero.png` 13 KB; JPEG dog photos 60 KB and 103 KB; WebP screenshots 31–64 KB via `<picture>` |
| 13 | Images without `width`/`height` | Affiliate logo, MySpace tiles, blog images | Added; the build fills them in for synced blog HTML |
| 14 | Prototypes used `lang="en"` | 8 pages | `en-GB` |
| 15 | `check_compliance.py` failed on `main` | `new-design.html` lacked `privacy-controls.js` and the cookies link | Fixed; compliance is now a CI deploy gate |
| 16 | Screenshot files in the site root with camera-roll names | `Screenshot_20261022-221052.png` and others | Renamed under `images/`, with 301s from the old URLs |

## Performance baseline

The PageSpeed Insights API was out of its shared daily quota when tested (7 Nov 2026), so lab scores could not be recorded. Page weight was measured instead in a real browser with the Resource Timing API (decoded bytes, homepage, default view):

| Homepage | Before (live) | After (this change, local build) |
| --- | --- | --- |
| Total decoded size | 452 KB | 140 KB |
| Images | 366 KB (`logo.png` 327 KB) | 51 KB (`logo-hero.png` 13 KB) |
| Requests | 14 | 14 |
| Cumulative layout shift | 0 | 0 |
| `<h1>` count | 2 | 1 |

About page: images were 1.86 MB, now 163 KB. After deploying, run PageSpeed Insights (mobile) for Home, Services and one project page and add the scores here. There is no Chrome UX Report field data yet, because traffic is too low.
