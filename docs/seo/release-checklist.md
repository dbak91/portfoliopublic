# SEO release checklist

## Every new page or post

1. Add the file to `public-site.json`, or put it in an allowlisted folder.
2. Give it a unique title, description, self-referencing canonical, Open Graph and Twitter tags (including `og:locale` `en_GB` and image alt), exactly one `<h1>`, and `width`/`height` on every image.
3. Add only page-specific JSON-LD (for example `SoftwareApplication`). The shared entities, WebPage and breadcrumbs are added at build time.
4. Link to it from at least two existing pages with descriptive anchor text.
5. Build and check locally:
   ```bash
   python scripts/stage_site.py && node scripts/prerender-blog.cjs && python scripts/build_seo.py && python scripts/check_seo.py
   ```
6. Confirm it appears in `.site/sitemap.xml`. Noindex or consolidated pages must not appear.
7. After merge, check the live URL, then request indexing in Search Console. IndexNow is sent automatically.
8. Check the social preview in LinkedIn Post Inspector.

## After each production deploy

```bash
curl -sI https://dbak91.co.uk/ | head -1
curl -sI https://dbak91.co.uk/index.html | grep -i -E "^(HTTP|location)"
curl -s -o /dev/null -w "%{http_code}\n" https://dbak91.co.uk/no-such-page
curl -s https://dbak91.co.uk/sitemap.xml | grep -c "<loc>"
curl -s https://dbak91.co.uk/robots.txt
```

Expect: 200 for `/`, a single 301 to `/` for `/index.html`, 404 for the missing page, one `<loc>` per indexable page, and robots listing the sitemap. If the domain cannot be reached, record the live check as BLOCKED with the failing probe. A local build is not proof of publication.

Validate one changed page's JSON-LD with the Schema.org validator (validator.schema.org) and Google's Rich Results Test. Generic WebSite, Organization and Service markup is valid even when Google offers no rich result for it.
