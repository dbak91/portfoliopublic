# SEO plan for dbak91.co.uk

The single SEO reference for this repository. It merges three agent-written specs (from GitHub Copilot, Claude and GPT, 7 Nov 2026) into one plan, keeps what each did best, and records what was built, what is deferred and why.

## How the three specs were combined

| Taken from | What it contributed | Why it was chosen |
| --- | --- | --- |
| Spec 3 (task-ID spec) | The backbone: findings checked against the live site, task IDs (T, S, C, X) with "done when" checks, on-page rules, the keyword map, the internal-linking plan and the release checklist. | Most concrete and testable; every task has an acceptance check. |
| Spec 1 (repo-specific spec) | Repository facts: `public-site.json` is the public allowlist, the stage → prerender pipeline, disclosures that must stay, `lastmod` only on real changes, and reporting live checks as BLOCKED rather than inferring success. | Only spec written against the actual build and deploy process. |
| Spec 2 (programme spec) | Guardrails: keyword themes are candidates until data proves demand, never invent clients or claims, deploy gates in CI, Core Web Vitals targets, no AI-only markup such as `llms.txt`. | Best on safety and process; its eight-document deliverable list is consolidated into the four documents here. |

Where they conflicted:

- **Business entity type.** Spec 3 asks for `ProfessionalService`. That is a `LocalBusiness` subtype, which Google expects to carry a street address, and spec 2 forbids publishing a private address. The site therefore uses `Organization` (`#organization`) with `areaServed: GB`.
- **Person name.** Spec 3 left a TODO. "David Baker" is already public on the CV and privacy pages, so it is used. No LinkedIn URL is published anywhere on the site, so `sameAs` lists GitHub only.
- **Social image size.** Specs 2 and 3 recommend 1200 × 630. The existing 1200 × 1200 square preview was a deliberate owner choice and is kept. Every other page has its own image in the same frame in `images/social/`, built by `scripts/build_social_previews.mjs` from `scripts/social-previews.json`; a blog post without one falls back to its hero.
- **Homepage duplication (T6).** Each project still appears once in each homepage view, because merging the two views would be a redesign. The duplicate H1 is fixed. Google renders the default simple view.
- **Rich results.** `SoftwareApplication` rich results need a rating or review. The site has none, so none are faked. The markup is still valid and describes each app.

## Indexing intent

| Area | Indexed | Notes |
| --- | --- | --- |
| Home, Services, CV, About, Blog, blog posts, project pages, MySpace profile, legal pages, AI Playground | Yes | Self-referencing canonical, in the generated sitemap. |
| `/myspace/projects/colouridentifier.html` | No (consolidated) | Canonical points to `/projects/colouridentifier.html`, the full page. |
| `/prototypes/`, `/a-star-cleaning/` | No | `noindex,nofollow` meta plus `X-Robots-Tag`. Crawlable so the directive is seen. |
| `new-design.html`, `404.html` | No | `noindex`. |

`robots.txt` allows everything and lists the sitemap; it is not used to hide pages.

## How the build works

Run in this order (CI does the same, and stops the deploy on any error):

1. `python scripts/stage_site.py`: copies only allowlisted public files into `.site/` and checks local links. Root-relative links (`/`) are supported.
2. `node scripts/prerender-blog.cjs`: builds blog pages from `blog-content/*.json`. It sets per-article Open Graph and Twitter tags, `BlogPosting` JSON-LD (author → Person, publisher → Organization), a byline with published and updated dates, related links, and the `Blog` JSON-LD on the index. It also removes `nofollow` from links to our own pages.
3. `python scripts/build_seo.py`: on every indexable page, merges all JSON-LD into one `@graph`. It adds the shared WebSite, Organization and Person entities (defined once, in this script), a WebPage node and a BreadcrumbList, fills in missing image dimensions, and writes `sitemap.xml`. Each `lastmod` is the last git commit that touched the page's source, ignoring commits marked `[no-lastmod]`.
4. `python scripts/check_seo.py`: the deployment gate. Each indexable page needs `lang="en-GB"`, exactly one `<h1>`, a unique title and description, and a self-referencing canonical. It also checks the complete Open Graph and Twitter tags, a staged `og:image`, `alt` and `width`/`height` on every `<img>`, and one JSON-LD graph with the shared entities and no dangling `@id` references. There must be no Review or AggregateRating markup and no internal links to redirecting URLs or with `nofollow`. The sitemap must exactly match the indexable pages, `robots.txt` must list it, and the custom 404 must be in place. Title and description length are warnings only.
5. After a production deploy, `scripts/indexnow.py` sends the URLs changed by the push to IndexNow (Bing, Yandex and others).

## Rules for every indexable page

- **Title:** about 50–60 characters, primary phrase first, ending `| Dbak91`, unique.
- **Meta description:** about 120–155 characters, unique, stating the offer and one fact (price, free, UK-wide). Never a keyword list.
- **One `<h1>`:** H2 for sections, H3 inside them. Decorative numbering such as "02 / Android app" is a label, never the heading.
- **Opening paragraph:** the first two sentences answer the page's main question.
- **Internal links:** descriptive anchor text such as "website packages from £55", not "click here". Link home with `/`, never `index.html`.
- **Images:** descriptive `alt` (empty only when decorative), plus `width` and `height`. Use WebP via `<picture>` for large screenshots, and `loading="lazy"` below the fold but not on the hero.
- **Facts:** prices, project counts and portfolio claims match `services.html`. When a price changes, the page, its JSON-LD and the blog posts change in the same commit.
- **Voice:** first person ("I") across the site and blog.
- **Disclosures that must stay:** full-time employment and mainly weekend availability, limited capacity, Android apps sideloaded (not Google Play), and WordPress/WooCommerce store setup as training, not an established service. Never put the employer's name on Home or Services.
- **Structured data:** only what the page visibly says. No fake reviews, ratings, addresses, opening hours or FAQs.

## Keyword map (candidates, not measured)

Search volumes are unverified. Once Search Console has data, check each phrase and swap any with no demand for the closest one that has some.

| Page | Primary phrase | Supporting phrases |
| --- | --- | --- |
| Home | affordable websites and Android apps UK | freelance web developer UK, weekend web developer |
| Services | small business website from £55 | one-page website price UK, sole trader website, custom Android app developer UK |
| James Sounds | free AAC soundboard app for Android | communication app for non-verbal autism, AAC app for old tablet |
| Custom Soundboard Lite (browser demo) | try AAC soundboard online | free picture soundboard in browser, AAC demo |
| VolumeRestore | Android lowers volume in car | Android treats car stereo as headphones |
| RdpOneClick | open unsigned .rdp file in one click | RDP security prompt every time |
| SortNewest | Android file picker sort newest first | default sort order file picker |
| GitHubDownloadNotifier | GitHub release download notifications | track GitHub release downloads Android |
| ColourIdentifier | identify colour from image on Android | get hex code from screenshot |
| CV, About | brand and name searches only | — |

## Task status (7 Nov 2026)

| ID | Task | Status |
| --- | --- | --- |
| T1 | 301 redirects | Done. http→https already worked. `dbak91.co.uk` was set as the Azure default domain on 7 Nov 2026, so `www` and the `azurestaticapps.net` host now 301 to it with the path kept (`http://www` takes two hops: Azure upgrades to HTTPS first). `/index.html` → `/` is configured; confirm on the PR preview. |
| T2 | Internal home links use `/` | Done on every page; the check fails on `index.html` home links. |
| T3 | robots.txt | Done: `Allow: /` plus the sitemap line. |
| T4 | Sitemap generated on deploy | Done (`build_seo.py`); the static `sitemap.xml` was removed. |
| T5 | noindex on demos and drafts | Already in place; verified by the check. |
| T6 | One H1 on Home | One H1 done. The duplicated project list is deferred (see above). |
| T7 | Custom 404 that returns 404 | Done: `404.html` via `responseOverrides`, noindex. |
| T8 | Images | ColourIdentifier and dog photos renamed, with 301s from the old paths. WebP for large screenshots. Hero logo 335 KB → 13 KB, dog photos 1.9 MB → 160 KB, MySpace logo 1.1 MB → 13 KB. Dimensions on every image. Blog images keep their synced names. |
| T9 | `lang="en-GB"`, HSTS, mixed content | Done; prototypes fixed. HSTS was already sent. |
| T10 | Core Web Vitals | Hero logo `fetchpriority="high"` and much smaller images. Measure after deploy (see baseline-audit.md). |
| T11 | No broken or redirecting internal links | Enforced by `stage_site.py` and `check_seo.py`. |
| C1 | Content contradictions | Blog price sentence fixed, Quora source removed, blog voice changed to "I", project count fixed. Services enquiry form now matches Home (it was broken). The Astar/AnnetteScents wording is an **owner decision**. |
| C2 | Titles, descriptions, headings | Main pages fixed; the remaining warnings are on legal pages. |
| C3 | Project pages around the searcher's problem | Done for RdpOneClick, VolumeRestore, SortNewest and GitHubDownloadNotifier. New ColourIdentifier page. All facts come from the repo READMEs. |
| C4 | New posts | **Owner**: posts need first-hand detail and owner review; topic list in owner-actions.md. |
| S1 | Shared JSON-LD | Done (build time). |
| S2 | Service and Offer on Services | Done: three services; website packages £55, £110, from £180; apps from £300; free troubleshooting. |
| S3 | SoftwareApplication | Done on all project pages, with breadcrumbs. |
| S4 | BlogPosting and breadcrumbs | Done. |
| S5 | Blog social tags | Done (`og:locale`, `og:image:alt`, Twitter tags, `article:*` times). |
| X1–X8 | External publishing | See [owner-actions.md](owner-actions.md). |

## Related documents

- [baseline-audit.md](baseline-audit.md): live evidence gathered before the change, and the performance baseline.
- [owner-actions.md](owner-actions.md): everything that needs your accounts, DNS or a decision, with exact steps.
- [release-checklist.md](release-checklist.md): what to do for each new page or post, and after each deploy.
