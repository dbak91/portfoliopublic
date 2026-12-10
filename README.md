# David Baker (MeatIsMurder) – Portfolio

A lightweight static portfolio: a landing page, CV, personal page, services page, AI Playground and detail pages for each featured project. Plain HTML, CSS and a tiny bit of vanilla JS. No build step. The optional `myspace/` profile includes its own images and theme files.

## Deploy and verify

Run `python scripts/stage_site.py` to create the public-only `.site/` output, `node scripts/prerender-blog.cjs` to build the blog, `python scripts/build_seo.py` to add structured data and generate `sitemap.xml`, then the checks: `python scripts/check_seo.py`, `python scripts/check_compliance.py` and `node --test scripts/compliance.test.cjs`. CI runs the same steps and will not deploy if a check fails. SEO rules and owner actions are in `docs/seo/`. The Azure workflow deploys `.site/`. For another static host, upload the complete staged directory, preserving paths, and configure equivalent response headers if it does not support `staticwebapp.config.json`. Never upload this whole repository.

The public manifest includes privacy, browser-storage, service/cancellation and accessibility pages. The .NET host uses the same public manifest and security headers. Internal `docs/`, API source and local settings are not public site files.

The AI Playground client streams answers from the separate Azure Function when that Function has `CHAT_ENABLED=true`. It keeps at most five questions and their replies in the current browser tab, without storing transcripts in site storage. The API defaults to unavailable unless `CHAT_ENABLED=true`; deploy the revised Function and the staged frontend/privacy notice together, then enable the setting only after confirming both live versions. The public site may still run its earlier chat code until both releases are made. The GlobalStandard deployment may process prompts outside the UK, and its per-instance rate limit is not a spending cap; monitor Azure consumption and apply appropriate abuse controls. Never put Azure credentials in client-side files.

The homepage contact form posts JSON to the same Function's `/api/contact` route. The Function validates the origin and fields, applies a per-instance rate limit and honeypot, then uses its managed identity to send through the dedicated Azure Communication Services resource. The visitor's address is used only as `Reply-To`; delivery goes to `hello@dbak91.co.uk`. Keep `CONTACT_ENABLED=false` until the Function settings, managed-identity role, backend and privacy notice are deployed together. The deployment workflow enables the public endpoints after publishing the Function.

Optional browser remembering is off by default. Visitors can allow it for up to 180 days or clear saved demo data on `cookies.html`. Display and demo values are routed through `assets/privacy-controls.js`.

## Compliance work

Read [the audit](docs/legal-compliance-audit.md) for the findings, verified Azure settings and outstanding business facts. Read [the weekend business setup guide](docs/weekend-business-setup.md) and [client engagement notes](docs/client-engagement-notes.md) before taking paid work. These are working documents, not a legal certification. No address or registration details have been invented.

## Extending
- Screenshots: add images to `images/` and reference them from the relevant `projects/*.html` page.
- CV: update `cv.html` with current experience and qualifications.

## Blog

Articles live in `blog-content/*.json`, with images in `images/blog/`. During deploy, `scripts/prerender-blog.cjs` builds `blog/<slug>.html` and the article list from them, with no API call. The BabyLoveGrowth trial that first supplied the articles has ended and its sync, API function and browser loader are removed; the articles were rewritten by hand in November 2026. When you edit one, set `"updatedAt"` so the page shows the updated date, and keep prices in step with `services.html`.

### Weekly AI post

`.github/workflows/weekly-blog.yml` adds one short post every Sunday at 09:00 UK time. GitHub cron runs in UTC, so it fires at 08:00 and 09:00 UTC and `--check-schedule` lets only the run at or after 09:00 London time post, once per Sunday. Run it from the Actions tab to post straight away.

It signs in to Azure with the existing `AZURE_FUNCTION_*` OIDC secrets (the `github-dbak91-portfolio-function` app, Contributor on the Function app), reads `AZURE_OPENAI_ENDPOINT`, `AZURE_OPENAI_DEPLOYMENT` (gpt-4.1-mini) and `AZURE_OPENAI_API_KEY` from the `dbak91-ai-playground` Function app settings, and runs `scripts/weekly-blog-post.cjs`, which:

1. takes the next unused topic from `scripts/weekly-blog/topics.json`, and lets the model choose once the list runs out;
2. sends the rules in `scripts/weekly-blog/prompt.md`, the Services page text and the topic's source pages as the only allowed facts, plus one hand-written post as a voice sample;
3. rejects drafts with prices that aren't on the Services page, links outside the site allowlist, HTML other than simple tags, summary sections, banned phrases or the wrong length, then asks the model to check the draft's claims against the sources, retrying up to four times;
4. writes `blog-content/<slug>.json` with a `generated` field recording the topic and model.

The workflow then runs the SEO gate, commits the post to `main` and redeploys the site. Edit `prompt.md` to change the voice or rules and `topics.json` to steer topics. To try it without publishing, set the three `AZURE_OPENAI_*` variables and run `node scripts/weekly-blog-post.cjs --dry-run sample.json`.
