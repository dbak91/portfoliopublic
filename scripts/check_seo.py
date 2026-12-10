"""Validate the staged site's SEO before deployment (run after build_seo.py).

Errors fail the build: they break indexing, canonicalisation, structured data
or the sitemap. Warnings flag on-page guideline misses (title and description
lengths) for a person to judge; they do not fail the build.
"""

import json
import re
import sys
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_seo import DEMO_DIRS, ORG_ID, ORIGIN, PERSON_ID, SITE, WEBSITE_ID, canonical_of, is_indexable, page_url  # noqa: E402

# Old URLs that now redirect (see staticwebapp.config.json); internal links must use the new URL.
REDIRECTED = {"index.html", "Screenshot_20261022-221052.png", "Screenshot_20261016-114913.png",
              "Screenshot_20261016-115152.png"}
REQUIRED_META = ["og:type", "og:title", "og:description", "og:url", "og:image", "og:image:alt", "og:locale",
                 "og:site_name", "twitter:card", "twitter:title", "twitter:description", "twitter:image",
                 "twitter:image:alt"]


class Page(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.lang = None
        self.meta: dict[str, str] = {}
        self.canonical = None
        self.h1 = 0
        self.images: list[dict] = []
        self.links: list[str] = []
        self.ld: list[str] = []
        self._ld = False
        self.title = ""
        self._title = False

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "html":
            self.lang = a.get("lang")
        elif tag == "meta" and (a.get("property") or a.get("name")):
            self.meta[a.get("property") or a.get("name")] = a.get("content") or ""
        elif tag == "link" and a.get("rel") == "canonical":
            self.canonical = a.get("href")
        elif tag == "h1":
            self.h1 += 1
        elif tag == "img":
            self.images.append(a)
        elif tag == "a" and a.get("href"):
            self.links.append(a["href"])
        elif tag == "script" and a.get("type") == "application/ld+json":
            self._ld = True
            self.ld.append("")
        elif tag == "title":
            self._title = True

    def handle_endtag(self, tag):
        if tag == "script":
            self._ld = False
        elif tag == "title":
            self._title = False

    def handle_data(self, data):
        if self._ld:
            self.ld[-1] += data
        if self._title:
            self.title += data


def references(value, found: set[str]) -> set[str]:
    if isinstance(value, dict):
        if set(value) == {"@id"}:
            found.add(value["@id"])
        for item in value.values():
            references(item, found)
    elif isinstance(value, list):
        for item in value:
            references(item, found)
    return found


def internal_target(page: Path, href: str) -> str | None:
    parts = urlsplit(href)
    if parts.scheme in {"mailto", "tel", "javascript"}:
        return None
    if parts.netloc and parts.netloc not in {"dbak91.co.uk", "www.dbak91.co.uk"}:
        return None
    if not parts.path:
        return None
    base = SITE if parts.path.startswith("/") or parts.netloc else page.parent
    target = (base / parts.path.lstrip("/")).resolve()
    try:
        return target.relative_to(SITE.resolve()).as_posix()
    except ValueError:
        return None


def main() -> None:
    errors: list[str] = []
    warnings: list[str] = []
    titles: dict[str, str] = {}
    descriptions: dict[str, str] = {}
    indexable: set[str] = set()
    noindex: set[str] = set()
    consolidated: dict[str, str] = {}

    for file in sorted(SITE.rglob("*.html")):
        relative = file.relative_to(SITE).as_posix()
        html = file.read_text(encoding="utf-8")
        page = Page()
        page.feed(html)
        where = relative
        if page.lang != "en-GB":
            errors.append(f"{where}: <html lang> must be en-GB")
        for href in page.links:
            target = internal_target(file, href)
            if target in REDIRECTED or (target and target.endswith("/index.html") and target.split("/")[0] not in DEMO_DIRS):
                errors.append(f"{where}: internal link to redirecting URL {href}")
            if "nofollow" in html and target and re.search(rf'<a [^>]*href="{re.escape(href)}"[^>]*rel="[^"]*nofollow', html):
                errors.append(f"{where}: internal link marked nofollow {href}")
        if not is_indexable(relative, html):
            noindex.add(page_url(relative))
            canonical = canonical_of(html)
            if canonical and canonical != page_url(relative) and "noindex" not in html:
                consolidated[where] = canonical
            continue
        url = page_url(relative)
        indexable.add(url)
        if page.canonical != url:
            errors.append(f"{where}: canonical {page.canonical!r} should be {url!r}")
        if page.h1 != 1:
            errors.append(f"{where}: expected exactly one <h1>, found {page.h1}")
        title = page.title.strip()
        description = page.meta.get("description", "")
        for label, value, seen in (("title", title, titles), ("description", description, descriptions)):
            if not value:
                errors.append(f"{where}: missing {label}")
            elif value in seen:
                errors.append(f"{where}: duplicate {label} (also on {seen[value]})")
            else:
                seen[value] = where
        if not 30 <= len(title) <= 65:
            warnings.append(f"{where}: title is {len(title)} characters (aim for 50-60)")
        if not 100 <= len(description) <= 160:
            warnings.append(f"{where}: description is {len(description)} characters (aim for 120-155)")
        for name in REQUIRED_META:
            if not page.meta.get(name):
                errors.append(f"{where}: missing {name}")
        if page.meta.get("og:url") != url:
            errors.append(f"{where}: og:url should match canonical")
        if page.meta.get("og:locale") != "en_GB":
            errors.append(f"{where}: og:locale should be en_GB")
        image = page.meta.get("og:image", "")
        if image.startswith(f"{ORIGIN}/") and not (SITE / urlsplit(image).path.lstrip("/")).is_file():
            errors.append(f"{where}: og:image {image} is not in the staged site")
        elif image and not image.startswith(f"{ORIGIN}/"):
            errors.append(f"{where}: og:image must be an absolute {ORIGIN} URL")
        for img in page.images:
            if img.get("alt") is None:
                errors.append(f"{where}: <img src={img.get('src')}> has no alt attribute")
            if not (img.get("width") and img.get("height")):
                errors.append(f"{where}: <img src={img.get('src')}> needs width and height")
        if len(page.ld) != 1:
            errors.append(f"{where}: expected one JSON-LD block, found {len(page.ld)}")
        for block in page.ld:
            try:
                data = json.loads(block)
            except json.JSONDecodeError as error:
                errors.append(f"{where}: invalid JSON-LD ({error})")
                continue
            ids = {node.get("@id") for node in data.get("@graph", [])}
            for required in (WEBSITE_ID, ORG_ID, PERSON_ID, f"{url}#webpage"):
                if required not in ids:
                    errors.append(f"{where}: JSON-LD graph lacks {required}")
            for ref in references(data, set()) - ids:
                if ref.startswith(ORIGIN):
                    errors.append(f"{where}: JSON-LD references undefined {ref}")
            if re.search(r'"@type":\s*"(Review|AggregateRating)"', block):
                errors.append(f"{where}: no Review/AggregateRating markup without real visible reviews")

    sitemap = SITE / "sitemap.xml"
    try:
        locs = [loc.text for loc in ET.parse(sitemap).getroot().iter("{http://www.sitemaps.org/schemas/sitemap/0.9}loc")]
    except (ET.ParseError, FileNotFoundError) as error:
        errors.append(f"sitemap.xml: {error}")
        locs = []
    if len(locs) != len(set(locs)):
        errors.append("sitemap.xml: duplicate URLs")
    for loc in set(locs) - indexable:
        errors.append(f"sitemap.xml: {loc} is not an indexable staged page")
    for where, target in consolidated.items():
        if target not in indexable:
            errors.append(f"{where}: canonical points to {target}, which is not an indexable page")
    for url in indexable - set(locs):
        errors.append(f"sitemap.xml: missing indexable page {url}")
    robots = (SITE / "robots.txt").read_text(encoding="utf-8") if (SITE / "robots.txt").is_file() else ""
    if f"Sitemap: {ORIGIN}/sitemap.xml" not in robots:
        errors.append("robots.txt: missing Sitemap line")
    if re.search(r"(?im)^Disallow:\s*/\s*$", robots):
        errors.append("robots.txt: must not disallow the whole site")
    not_found = SITE / "404.html"
    if not not_found.is_file() or "noindex" not in not_found.read_text(encoding="utf-8"):
        errors.append("404.html: missing or not noindex")
    config = json.loads((SITE / "staticwebapp.config.json").read_text(encoding="utf-8"))
    if config.get("responseOverrides", {}).get("404", {}).get("rewrite") != "/404.html":
        errors.append("staticwebapp.config.json: 404 responses should rewrite to /404.html")
    # Shared scripts run on root pages and Googlebot renders them, so links they set count too.
    redirected = "|".join(re.escape(name) for name in sorted(REDIRECTED))
    for script in sorted((SITE / "assets").glob("*.js")):
        for match in re.finditer(rf"""['"](?:\./|/)?({redirected})(?:[?#][^'"]*)?['"]""", script.read_text(encoding="utf-8")):
            errors.append(f"assets/{script.name}: script links to redirecting URL {match.group(0)}")

    for warning in warnings:
        print(f"warning: {warning}")
    for error in errors:
        print(f"ERROR: {error}")
    if errors:
        raise SystemExit(f"SEO checks failed with {len(errors)} error(s).")
    print(f"SEO checks passed: {len(indexable)} indexable pages, {len(noindex)} noindex pages, "
          f"{len(warnings)} warning(s).")


if __name__ == "__main__":
    main()
