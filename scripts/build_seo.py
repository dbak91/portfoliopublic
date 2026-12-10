"""Add shared structured data to staged pages and generate sitemap.xml.

Run after scripts/stage_site.py and scripts/prerender-blog.cjs. Works only on the
staged .site directory, so source pages keep just their page-specific JSON-LD.

For every indexable page (no robots noindex, outside the demo folders) this:
  * merges all of the page's JSON-LD into one @graph,
  * adds the shared WebSite, Organization and Person entities (defined once here),
  * adds a WebPage node and a BreadcrumbList for the page.
It then writes .site/sitemap.xml from those pages. <lastmod> is the date of the
last commit that touched the page's source file; commits whose message contains
[no-lastmod] (sitewide mechanical edits) are ignored, so lastmod tracks real
content changes rather than deployments.
"""

import datetime
import json
import re
import struct
import subprocess
from pathlib import Path
from xml.sax.saxutils import escape

ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / ".site"
ORIGIN = "https://dbak91.co.uk"
DEMO_DIRS = {"prototypes", "a-star-cleaning"}

PERSON_ID = f"{ORIGIN}/#developer"
ORG_ID = f"{ORIGIN}/#organization"
WEBSITE_ID = f"{ORIGIN}/#website"

# Shared entities. Every value must stay true and visible somewhere on the site.
SHARED = [
    {
        "@type": "WebSite",
        "@id": WEBSITE_ID,
        "url": f"{ORIGIN}/",
        "name": "Dbak91",
        "inLanguage": "en-GB",
        "publisher": {"@id": ORG_ID},
    },
    {
        "@type": "Organization",
        "@id": ORG_ID,
        "name": "Dbak91",
        "url": f"{ORIGIN}/",
        "logo": {"@type": "ImageObject", "url": f"{ORIGIN}/logo.png", "width": 600, "height": 600},
        "email": "hello@dbak91.co.uk",
        "description": "Independent UK websites, custom sideloaded Android apps and plain-English technology advice, primarily at weekends.",
        "areaServed": {"@type": "Country", "name": "United Kingdom"},
        "founder": {"@id": PERSON_ID},
    },
    {
        "@type": "Person",
        "@id": PERSON_ID,
        "name": "David Baker",
        "alternateName": "Dbak91",
        "url": f"{ORIGIN}/cv.html",
        "jobTitle": "Software Developer",
        "sameAs": ["https://github.com/dbak91"],
        "knowsAbout": ["Operating system software", "Mainframe software", "C#", ".NET MAUI",
                       "Android development", "Web development"],
    },
]

# WebPage subtype and breadcrumb label per path; other pages use WebPage and their title.
PAGE_TYPES = {"cv.html": "ProfilePage", "personal.html": "AboutPage", "blog.html": "CollectionPage"}
LABELS = {"services.html": "Services", "cv.html": "CV", "personal.html": "About", "blog.html": "Blog",
          "ai-playground.html": "AI Playground", "myspace/": "MySpace"}
PARENTS = {"blog/": ("Blog", "blog.html"), "myspace/projects/": ("MySpace", "myspace/")}

LD_BLOCK = re.compile(r'<script type="application/ld\+json"[^>]*>(.*?)</script>\s*', re.S)


def meta(html: str, attr: str, name: str) -> str | None:
    match = re.search(rf'<meta {attr}="{re.escape(name)}" content="([^"]*)"', html)
    return match and unescape(match.group(1))


def unescape(text: str) -> str:
    return (text.replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", '"')
            .replace("&#39;", "'").replace("&amp;", "&"))


def page_url(relative: str) -> str:
    if relative == "index.html":
        return f"{ORIGIN}/"
    if relative.endswith("/index.html"):
        return f"{ORIGIN}/{relative[:-len('index.html')]}"
    return f"{ORIGIN}/{relative}"


def canonical_of(html: str) -> str | None:
    match = re.search(r'<link rel="canonical" href="([^"]*)"', html)
    return match and match.group(1)


def is_indexable(relative: str, html: str) -> bool:
    """Indexable = not a demo, not noindex, and not consolidated into another URL by its canonical."""
    robots = (meta(html, "name", "robots") or "").lower()
    canonical = canonical_of(html)
    return (relative.split("/")[0] not in DEMO_DIRS and "noindex" not in robots and relative != "404.html"
            and canonical in (None, page_url(relative)))


def image_size(path: Path) -> tuple[int, int] | None:
    """Read width and height from PNG, JPEG or WebP headers (no imaging library needed in CI)."""
    try:
        data = path.read_bytes()
    except OSError:
        return None
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return struct.unpack(">II", data[16:24])
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        chunk = data[12:16]
        if chunk == b"VP8X":
            return 1 + int.from_bytes(data[24:27], "little"), 1 + int.from_bytes(data[27:30], "little")
        if chunk == b"VP8 ":
            w, h = struct.unpack("<HH", data[26:30])
            return w & 0x3FFF, h & 0x3FFF
        if chunk == b"VP8L":
            bits = int.from_bytes(data[21:25], "little")
            return (bits & 0x3FFF) + 1, ((bits >> 14) & 0x3FFF) + 1
    if data[:2] == b"\xff\xd8":
        i = 2
        while i + 9 < len(data):
            if data[i] != 0xFF:
                i += 1
                continue
            marker, length = data[i + 1], struct.unpack(">H", data[i + 2:i + 4])[0]
            if 0xC0 <= marker <= 0xCF and marker not in (0xC4, 0xC8, 0xCC):
                h, w = struct.unpack(">HH", data[i + 5:i + 9])
                return w, h
            i += 2 + length
    return None


def add_image_sizes(page: Path, html: str) -> str:
    """Give <img> tags without width/height their intrinsic size to prevent layout shift (synced blog HTML lacks them)."""
    def sized(match: re.Match) -> str:
        tag = match.group(0)
        src = re.search(r'src="([^"]+)"', tag)
        if " width=" in tag or not src or re.match(r"[a-z]+:", src.group(1)):
            return tag
        size = image_size((page.parent / src.group(1)).resolve())
        return tag[:-1].rstrip("/ ") + f' width="{size[0]}" height="{size[1]}">' if size else tag
    return re.sub(r"<img\b[^>]*>", sized, html)


def title_of(html: str) -> str:
    match = re.search(r"<title>(.*?)</title>", html, re.S)
    return unescape(match.group(1).strip()) if match else ""


def label_for(path: str, title: str) -> str:
    if path in LABELS:
        return LABELS[path]
    return re.split(r"\s*[|:]\s*", title)[0]


def breadcrumb(url: str, path: str, title: str) -> dict:
    trail = [("Home", f"{ORIGIN}/")]
    for prefix, (name, parent) in PARENTS.items():
        if path.startswith(prefix):
            trail.append((name, f"{ORIGIN}/{parent}"))
    trail.append((label_for(path, title), url))
    return {
        "@type": "BreadcrumbList",
        "@id": f"{url}#breadcrumb",
        "itemListElement": [{"@type": "ListItem", "position": i, "name": name, "item": item}
                            for i, (name, item) in enumerate(trail, 1)],
    }


def nodes_from(block: str) -> list[dict]:
    data = json.loads(block)
    items = data.get("@graph", [data]) if isinstance(data, dict) else data
    return [{k: v for k, v in item.items() if k != "@context"} for item in items]


def merge(nodes: list[dict]) -> list[dict]:
    merged: dict[str, dict] = {}
    anonymous = []
    for node in nodes:
        key = node.get("@id")
        if key is None:
            anonymous.append(node)
        else:
            merged[key] = {**merged.get(key, {}), **node}
    return [*merged.values(), *anonymous]


def ld_script(graph: list[dict]) -> str:
    text = json.dumps({"@context": "https://schema.org", "@graph": graph}, ensure_ascii=False, indent=1)
    return '<script type="application/ld+json">\n' + text.replace("</", "<\\/") + "\n</script>\n"


def enrich(relative: str, html: str) -> str:
    url = page_url(relative)
    path = url[len(ORIGIN) + 1:]
    title = title_of(html)
    page_nodes = [node for block in LD_BLOCK.findall(html) for node in nodes_from(block)]
    webpage = {
        "@type": PAGE_TYPES.get(path, "WebPage"),
        "@id": f"{url}#webpage",
        "url": url,
        "name": title,
        "description": meta(html, "name", "description") or "",
        "inLanguage": "en-GB",
        "isPartOf": {"@id": WEBSITE_ID},
    }
    image = meta(html, "property", "og:image")
    if image:
        webpage["primaryImageOfPage"] = {"@type": "ImageObject", "url": image}
    if path == "":
        webpage["about"] = {"@id": ORG_ID}
    else:
        webpage["breadcrumb"] = {"@id": f"{url}#breadcrumb"}
        page_nodes = [n for n in page_nodes if n.get("@type") != "BreadcrumbList"] + [breadcrumb(url, path, title)]
    if path == "cv.html":
        webpage["mainEntity"] = {"@id": PERSON_ID}
    graph = merge([*SHARED, webpage, *page_nodes])
    html = LD_BLOCK.sub("", html)
    return html.replace("</head>", ld_script(graph) + "</head>", 1)


def git_date(source: Path) -> str:
    today = datetime.date.today().isoformat()
    relative = source.relative_to(ROOT).as_posix()
    try:
        dirty = subprocess.run(["git", "status", "--porcelain", "--", relative], cwd=ROOT,
                               capture_output=True, text=True, check=True).stdout.strip()
        if dirty:
            return today
        date = subprocess.run(["git", "log", "-1", "--format=%cs", "--invert-grep",
                               "--grep=\\[no-lastmod\\]", "--", relative], cwd=ROOT,
                              capture_output=True, text=True, check=True).stdout.strip()
        return date or today
    except (OSError, subprocess.CalledProcessError):
        return today


def source_for(relative: str) -> Path:
    if relative.startswith("blog/"):
        return ROOT / "blog-content" / (Path(relative).stem + ".json")
    return ROOT / relative


def lastmod(relative: str) -> str:
    date = git_date(source_for(relative))
    if relative.startswith("blog/"):
        article = json.loads(source_for(relative).read_text(encoding="utf-8"))
        stated = str(article.get("updatedAt") or article.get("publishedAt") or "")[:10]
        date = max(date, stated) if stated else date
    return date


def main() -> None:
    if not (SITE / "index.html").is_file():
        raise SystemExit("Run scripts/stage_site.py and scripts/prerender-blog.cjs first.")
    entries = []
    for page in sorted(SITE.rglob("*.html")):
        relative = page.relative_to(SITE).as_posix()
        html = page.read_text(encoding="utf-8")
        if not is_indexable(relative, html):
            continue
        page.write_text(enrich(relative, add_image_sizes(page, html)), encoding="utf-8", newline="\n")
        entries.append((page_url(relative), lastmod(relative)))
    entries.sort(key=lambda entry: (entry[0] != f"{ORIGIN}/", entry[0]))
    lines = ['<?xml version="1.0" encoding="UTF-8"?>',
             '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    lines += [f"  <url><loc>{escape(url)}</loc><lastmod>{date}</lastmod></url>" for url, date in entries]
    lines.append("</urlset>")
    (SITE / "sitemap.xml").write_text("\n".join(lines) + "\n", encoding="utf-8", newline="\n")
    print(f"Added structured data to {len(entries)} indexable pages and wrote sitemap.xml.")


if __name__ == "__main__":
    main()
