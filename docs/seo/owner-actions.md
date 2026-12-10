# Owner actions

The repository changes do not get the site found on their own. These steps need your accounts, DNS or a decision, so they were prepared but not done. Work through them in this order.

## 1. Redirect www and the Azure host to the main domain (T1): done 7 Nov 2026

`dbak91.co.uk` is now the default domain: `www` and the `azurestaticapps.net` host return 301 to it with the path kept. The steps are kept here for reference.

1. Azure portal → Static Web App **Dbak91App** → **Custom domains**.
2. Select `dbak91.co.uk` → **Set default**. Azure then redirects the app's other domains to it, path included.
3. Check that each of these returns a single redirect to `https://dbak91.co.uk/`:
   ```bash
   curl -sI https://www.dbak91.co.uk/services.html | grep -i -E "^(HTTP|location)"
   curl -sI https://delightful-mushroom-0604f1010.6.azurestaticapps.net/ | grep -i -E "^(HTTP|location)"
   ```
4. If you ever need to undo it, select the domain and choose **Unset default**.

## 2. Google Search Console (X1)

The domain property `sc-domain:dbak91.co.uk` is already verified.

1. After this change deploys, open **Sitemaps** and resubmit `https://dbak91.co.uk/sitemap.xml`.
2. Use **URL inspection** (the top search box) and request indexing for the materially changed pages: Home, Services, the five project pages, and `/blog/custom-website-development.html`.
3. After 2–4 weeks, check the **Pages** report. The prototypes, `new-design.html` and `/myspace/projects/colouridentifier.html` should show as excluded ("noindex" or "Alternate page with proper canonical"). Nothing else should be excluded.

## 3. Bing Webmaster Tools and IndexNow (X2)

1. Sign in at bing.com/webmasters → **Import from Google Search Console**. This verifies the site and imports the sitemap.
2. IndexNow is already wired up: the key file `https://dbak91.co.uk/8c248c0fd9c9b8963f52f18f8ccd8fbf.txt` deploys with the site, and every production deploy sends the changed URLs. To check, open the "Notify IndexNow" step in the GitHub Actions log: 200 or 202 means accepted.

## 4. GitHub (X4)

Each project repository's **About → Website** field is empty. Set each one to its project page:

| Repository | Website |
| --- | --- |
| dbak91/RdpOneClick | https://dbak91.co.uk/projects/rdponeclick.html |
| dbak91/VolumeRestore | https://dbak91.co.uk/projects/volumerestore.html |
| dbak91/SortNewest | https://dbak91.co.uk/projects/sortnewest.html |
| dbak91/GitHubDownloadNotifier | https://dbak91.co.uk/projects/githubdownloadnotifier.html |
| dbak91/ColourIdentifier | https://dbak91.co.uk/projects/colouridentifier.html |
| dbak91/CustomSoundboard, dbak91/CustomSoundboardLite | https://dbak91.co.uk/projects/james-sounds.html |

Also set your GitHub profile website to `https://dbak91.co.uk`. On the GitHub Pages mock-ups that use real business names (Astar, AnnettesScents2), add `<meta name="robots" content="noindex">` and a "Built by Dbak91" footer link.

## 5. Decisions only you can make

- **Astar and AnnetteScents wording (C1).** Home calls them "hosting-practice mock-ups"; the draft `new-design.html` calls them "real screenshots of websites I have built". Both are true, but describe them the same way everywhere, and say whether they are client sites.
- **Blog links on Home.** Spec 3 wants Home to link the two newest posts. PR #91 deliberately moved Blog to the footer, so this change does not add them.
- **LinkedIn (X5).** If you want LinkedIn in the structured data, add its URL to `sameAs` in `scripts/build_seo.py` and link it visibly on the CV page. Add the website and Featured links to Services and James Sounds on LinkedIn.
- **Analytics (X3).** None is installed. A cookieless tool avoids a consent banner. GA4 would need consent controls and updates to `cookies.html` and `privacy.html` in the same release.
- **Google Business Profile (X7, optional).** Only as a service-area business with the address hidden, category "Website designer", area United Kingdom. Never a virtual office.
- **TitanBuildPC credit link (X6).** Ask the client, in writing, for a "Website by Dbak91" footer link once the site is finished.

## 6. New blog posts (C4)

One or two a month, each tied to a service or project. Each needs first-hand detail from your own work and primary sources only (no forums), and you review it before it is published. Suggested topics:

1. How much a small business website costs in the UK, using your own published prices.
2. One-page or five-page website: which a sole trader needs.
3. How to sideload an Android app safely (supports the £300 app offer).
4. Fixing Android's volume drop in the car (links to VolumeRestore).
5. Stopping the RDP security prompt for trusted files (links to RdpOneClick).
6. Turning an old Android tablet into an AAC device (links to James Sounds).
7. Domains and hosting explained for sole traders.

The BabyLoveGrowth trial has ended and its sync is removed, so the articles in `blog-content/` are now edited by hand: set `"updatedAt"` in an article's JSON when you change it, so the page shows the updated date. A weekly post is also added automatically every Sunday at 09:00 by `.github/workflows/weekly-blog.yml` (see the README); skim each one, and edit or delete it in `blog-content/` if anything is off.
