"""Tell IndexNow search engines (Bing, Yandex, Seznam, Naver and others) which public URLs changed.

Run by the deploy workflow after a production deployment of main:
    python3 scripts/indexnow.py <before-sha> <after-sha>
Outside GitHub Actions it is a dry run that only prints the URLs; pass --submit to send.
Maps the files changed between the two commits to staged sitemap URLs. If the range
is unavailable (first push, manual run), it submits URLs whose sitemap lastmod is today.
Failures are reported but never fail the deployment. The key file at the site root
(<key>.txt) proves ownership; the key is public by design.
"""

import datetime
import json
import os
import subprocess
import sys
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / ".site"
HOST = "dbak91.co.uk"
KEY = "8c248c0fd9c9b8963f52f18f8ccd8fbf"
NS = "{http://www.sitemaps.org/schemas/sitemap/0.9}"


def sitemap() -> dict[str, str]:
    root = ET.parse(SITE / "sitemap.xml").getroot()
    return {url.find(f"{NS}loc").text: url.find(f"{NS}lastmod").text for url in root.iter(f"{NS}url")}


def url_for(path: str) -> str:
    if path.startswith("blog-content/") and path.endswith(".json"):
        path = f"blog/{Path(path).stem}.html"
    if path == "index.html":
        return f"https://{HOST}/"
    if path.endswith("/index.html"):
        path = path[: -len("index.html")]
    return f"https://{HOST}/{path}"


def changed(before: str, after: str) -> list[str] | None:
    if not before or set(before) == {"0"}:
        return None
    result = subprocess.run(["git", "diff", "--name-only", before, after], cwd=ROOT, capture_output=True, text=True)
    return result.stdout.split() if result.returncode == 0 else None


def main() -> None:
    urls = sitemap()
    args = [a for a in sys.argv[1:] if a != "--submit"]
    submit = "--submit" in sys.argv or os.environ.get("GITHUB_ACTIONS") == "true"
    files = changed(*(args + ["", ""])[:2])
    if files is None:
        today = datetime.date.today().isoformat()
        targets = sorted(url for url, lastmod in urls.items() if lastmod == today)
    else:
        targets = sorted({url_for(f) for f in files} & urls.keys())
    if not targets:
        print("IndexNow: no changed public URLs to submit.")
        return
    if not submit:
        print(f"IndexNow dry run (use --submit to send) for {len(targets)} URL(s): {', '.join(targets)}")
        return
    body = json.dumps({"host": HOST, "key": KEY, "keyLocation": f"https://{HOST}/{KEY}.txt", "urlList": targets}).encode()
    request = urllib.request.Request("https://api.indexnow.org/indexnow", data=body, method="POST",
                                     headers={"Content-Type": "application/json; charset=utf-8"})
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            print(f"IndexNow: HTTP {response.status} for {len(targets)} URL(s): {', '.join(targets)}")
    except urllib.error.HTTPError as error:
        print(f"IndexNow: HTTP {error.code} ({error.reason}); URLs not accepted: {', '.join(targets)}")
    except OSError as error:
        print(f"IndexNow: request failed ({error})")


if __name__ == "__main__":
    main()
