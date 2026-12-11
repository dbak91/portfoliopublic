# Learn2Sign web app

The page is served at `https://dbak91.co.uk/projects/Learn2Sign/`. The Azure Static Web Apps route redirects the no-slash form to that canonical URL.

## Architecture

This is intentionally buildless HTML, CSS and JavaScript. The browser fetches four small JSON files at startup, but it fetches an MP4 only when somebody opens or practises that sign. Search, favourites, memory boxes, streaks, quizzes, phrase sequencing and the three learning plans all run in the browser. Sign viewing and phrase playback speak the words; the three learning plans are multiple-choice quizzes, while self-rated flashcards are a Practice menu option. Both stay silent until the answer is revealed or selected, then speak the correct word. Under each sign, *Slow* plays the video at half speed (and speaks more slowly) and stays on from sign to sign until turned off; *Replay audio* says the word again, and in practice it appears only once the answer is revealed or selected. Learning needs no Azure Function, database or Blob account; only the usage counts below use one.

`learn2sign.js` converts each Android manifest row into a web path:

```js
video: 'media/words/' + fileName(sign.Media),
poster: 'media/words/' + fileName(sign.Poster)
```

This keeps the generated catalogue as the source of truth while allowing the Android and web projects to organise assets differently.

Progress uses the portfolio's existing optional-storage control:

```js
DbakPrivacy.setItem('learn2signProgress', JSON.stringify(progress));
```

Without the visitor's storage permission, the same API keeps progress in memory for the current page only.

## Advertising

Every sign stays free to watch. Adverts appear above (`#l2s-ad-rail`) and below (`#l2s-ad-inline`) the dictionary and practice screens, and on ad-break screens during practice. The Learn home, Progress, Credits, phrase builder, sign viewer and every other page on dbak91.co.uk show no adverts. `staticwebapp.config.json` relaxes the Content Security Policy for `/projects/Learn2Sign/*` only, so an ad script added anywhere else is blocked by the browser. `scripts/learn2sign-ads.test.cjs` fails the deployment if another route relaxes the policy or another public page references ad code.

### Formats

`ad-config.js` uses `provider: 'adsterra'` with the units of Adsterra site 6208351 (`dbak91.co.uk`, category Other, adult ads off), approved on 17 November 2026. With no valid units the rail stays hidden and nothing is requested.

| Screen | Above | Below |
| --- | --- | --- |
| Dictionary | Banner: 728×90, 468×60 or 320×50, the largest that fits | Banner, usually 300×250 |
| Practice menu and questions | The same banner, sticking under the header while scrolling | Banner, usually 300×250 |
| Ad break | Banner, usually 300×250 | Native Banner |
| End of a practice session | Native Banner | Banner, usually 300×250 |

A unit is never used in both areas of one screen.

Formats left out on purpose: Popunder and Smartlink (Direct Link) open or redirect to offer pages, and Social Bar floats over the page, where it can cover a sign video or the mobile navigation. Pop-up and countdown ads are also listed as Better Ads Standards violations, which Chrome enforces by filtering all ads on a site. An ad break is therefore a screen of its own between questions with a Continue button that works at once, not an overlay or a countdown. Adsterra offered publishers no video format when checked on 22 November 2026.

### Behaviour

- **Consent first.** UK PECR requires consent for ad-network cookies, so no Adsterra request is made until the visitor chooses *Allow adverts* in the top area. The choice is stored as `learn2signAdChoice` through `DbakPrivacy`, and choosing *Allow adverts* also turns on site-wide remembering (`DbakPrivacy.allowRemembering()`), so the choice lasts 180 days. *No thanks* does not change remembering, so a decline lasts 180 days only when remembering is already on. *Ad choices* beside an advert asks again; declining leaves a one-line note and keeps the games closed.
- **Required for games.** Flashcards and quizzes, including the Beginner, Intermediate and Refresher quizzes, run only when adverts are allowed. Until then, or after *Ad choices* withdraws consent mid-game, `renderAdGate` replaces the question and keeps the session. It also appears when every ad script, or the ad code itself, is blocked, with *Try again*. An unfilled advert or a timeout never stops a game, and with no valid units there is no gate. The dictionary, level lists, phrase builder and Progress never need adverts.
- **Breaks.** A break is due after 6 correct or 3 incorrect answers, whichever comes first, and then both counts restart (`cadence` in `ad-config.js`). Counts carry across rounds. A break is skipped when adverts are not allowed or the last one failed to load.
- **No reload per answer.** Both areas sit outside `#app-view`, so re-rendering a question keeps the same adverts. New ones load when the kind of screen changes, including each side of a break, or when a new session starts at least `minSecondsBetweenRefreshes` (30 s) after the last load.
- **Blocked or empty.** If the script fails or is blocked (8 s limit), or nothing renders within 6 s, the rail shows a one-line note instead of an empty box. The dictionary carries on normally, and a game stops only if the scripts were blocked outright.
- **Sandboxed.** Ad code never runs in the Learn2Sign page. Each unit loads in its own `data:` frame with `sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"`, so an advert cannot redirect the page (a visitor reported one doing so right after *Allow adverts*), reach the page or its storage, or open a pop-up without a tap. A tap on an advert opens it in a new tab. A `data:` document always has its own opaque origin, which is what makes `allow-same-origin` safe here; without it Adsterra's inner frames render blank. Never switch to `srcdoc` or `blob:` (they share the page's origin) and never add `allow-top-navigation`. The frame gives the ad code memory-only stand-ins for storage and cookies, which the Native Banner needs. The Learn2Sign CSP allows `frame-src data:` for this.
- `provider: 'mock'` restores the local text-only demo ads and countdown dialog for previews. `provider: 'adsense'` keeps the earlier Google adapter (`client` and `slots`).

### Adsterra units

| Unit | Dashboard name | Unit ID |
| --- | --- | --- |
| Native Banner | NativeBanner_1 | 32334561 |
| Banner 468×60 | 468x60_1 | 32334562 |
| Banner 320×50 | 320x50_1 | 32334563 |
| Banner 300×250 | 300x250_1 | 32334564 |
| Banner 728×90 | 728x90_1 | 32334565 |

To replace a unit, open **Websites → dbak91.co.uk → Get code** and copy the key and script address into `ad-config.js`. For a banner the key is the `'key'` value in `atOptions`. For the Native Banner it is the part of `container-…` after the dash. Adsterra currently serves codes as `https://bauval.org/<n>/<key>`; `node --test scripts/learn2sign-ads.test.cjs` rejects an address that does not end in its own key. Use each code once, because Adsterra warns that reusing a Native Banner code on one page can conflict.

Adsterra documents no per-category blocking for publishers, so ask support or your account manager to exclude gambling, dating, crypto and forex, and sweepstakes advertisers, and report unsuitable creatives as they appear. After deploying, confirm the live page gets the relaxed policy: `curl -sI https://dbak91.co.uk/projects/Learn2Sign/ | grep -i content-security` should show `script-src 'self' 'unsafe-inline' https:`. If Adsterra asks for an `ads.txt` row, add `ads.txt` at the site root and list it in `public-site.json` and the .NET host project in the same release.

## Usage counts

`usage.js` sends an event name to `api/src/functions/learn2signUsage.js`, which adds one to a total in the `learn2signusage` table of the Function app's own storage account. It runs only on dbak91.co.uk, stores nothing in the browser, and sends nothing when Global Privacy Control or Do Not Track is on. Blocked or failed requests are ignored.

| Event | Counted |
| --- | --- |
| `visit` | Each time the app loads |
| `visitor` | Once per address and browser type each day (UTC) |
| `dictionary`, `phrase` | Once per load, at the first dictionary sign opened or phrase built |
| `gate-shown`, `ads-allowed`, `ads-declined`, `ads-blocked` | Once per load each |
| `start-*`, `finish-*` | Each session, for `beginner`, `intermediate`, `refresher`, `quiz` and `flashcards` |
| `visit-from-*`, `start-from-*` | When the visitor came from `reddit` or `facebook`, by referrer or by a link ending `?from=reddit` or `?from=facebook` |

To count visitors, the Function makes a code from the address and browser type with that day's random secret. Codes and secret live in `learn2signvisitors<date>`, which a timer deletes at 00:05 UTC the next day, so nobody can be followed from one day to the next. Addresses are never stored by this code. Shared networks undercount and changing networks overcount.

The Learn home and the homepage project cards show the all-time visits and practice sessions started. For the daily breakdown, sign in with `az login` and run:

```powershell
python scripts/learn2sign_usage.py --days 14
```

To pause counting, set the Function app setting `LEARN2SIGN_USAGE_ENABLED` to `false`.

## Content release gate

The browser catalogue is generated from the Android repository instead of being copied by hand:

```powershell
python scripts/build_learn2sign_web.py --source ..\Learn2Sign
python scripts/build_learn2sign_web.py --check
```

Only allow-listed Creative Commons or public-domain entries with no outstanding clearance marker are copied. The browser set includes single-sign and single-phrase filmed material: Sign Monkey, The BSL Parlour, the BSL/DGS iconicity database, the BSL priming study, and the per-video CC BY YouTube recordings in `licensed-signs.json` (with licence evidence in `licensed-signs-provenance.json`). Subtitle-timed clips from longer recordings (`bsl-corpus-clips.json`), long-form `licensed-recordings.json`, and the BSL Corpus lexical-elicitation pack stay out of the web build pending manual sign-boundary review. Candidate sources, including `bsldict-pilot.json` and the unaudited `subsign-gaps.json`, are explicitly excluded from the web build.

The generated `data/clearance-report.json` records the source manifests, counts and licences. CI runs `--check` before staging or deployment, verifying every catalogue row, category/plan reference and local media file.

This boundary is deliberately asymmetric: the APK repository keeps all potential sources for review, while the public commercial website contains only the cleared subset.
