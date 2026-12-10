"""Check the deployed file set, privacy boundaries and legal-link coverage."""
import json
import re
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / ".site"


class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.assets = []
        self.links = []
        self.ids = []
        self.demo = False

    def handle_starttag(self, tag, attributes):
        attrs = dict(attributes)
        if attrs.get("id"):
            self.ids.append(attrs["id"])
        if tag == "script" and attrs.get("src"):
            self.assets.append(attrs["src"])
        if tag == "a":
            self.links.append(attrs.get("href", ""))
        if tag == "aside" and attrs.get("class") == "demo-notice":
            self.demo = True


def main():
    pages = list(SITE.rglob("*.html"))
    assert pages, "Run scripts/stage_site.py first"
    for page in pages:
        content = page.read_text(encoding="utf-8")
        parsed = Page()
        parsed.feed(content)
        assert parsed.assets and "privacy-controls.js" in parsed.assets[0], page
        assert "localStorage." not in content, page
        assert len(parsed.ids) == len(set(parsed.ids)), f"Duplicate IDs in {page}"
        for legal in ["privacy.html", "cookies.html#settings", "terms.html", "accessibility.html"]:
            assert any(link.endswith(legal) for link in parsed.links), f"Missing {legal} on {page}"
        if page.relative_to(SITE).parts[0] in {"prototypes", "a-star-cleaning"}:
            assert parsed.demo, f"No static demo notice on {page}"
            assert 'content="noindex,nofollow"' in content, page
    for name in ["privacy.html", "cookies.html", "terms.html", "accessibility.html", "staticwebapp.config.json"]:
        assert (SITE / name).is_file(), name
        assert name in (ROOT / "src/portfolio.Host/portfolio.Host.csproj").read_text(encoding="utf-8"), name
    for script in SITE.rglob("*.js"):
        content = script.read_text(encoding="utf-8")
        if script.name != "privacy-controls.js":
            assert "localStorage." not in content, f"Storage bypass in {script}"
    mailto_addresses = []
    for public_file in [*pages, *SITE.rglob("*.js")]:
        content = public_file.read_text(encoding="utf-8")
        assert "dbaker.softdev@gmail.com" not in content.lower(), f"Old contact address in {public_file}"
        mailto_addresses.extend(re.findall(r"mailto:([^?\s\"'<>]+)", content, flags=re.IGNORECASE))
    assert mailto_addresses, "No public contact email found"
    assert all(address.lower() == "hello@dbak91.co.uk" for address in mailto_addresses), mailto_addresses
    chat_client = (SITE / "assets/main.js").read_text(encoding="utf-8")
    chat_page = (SITE / "ai-playground.html").read_text(encoding="utf-8")
    assert "fetch('https://dbak91-ai-playground.azurewebsites.net/api/chat'" in chat_client
    assert "fetch('https://dbak91-ai-playground.azurewebsites.net/api/contact'" in chat_client
    assert "window.location.href='mailto:hello@dbak91.co.uk" not in chat_client
    assert "maxTurns=5" in chat_client
    assert "Live AI is paused" not in chat_page
    assert "outside the UK" in chat_page and "abuse monitoring" in chat_page
    privacy_text = (SITE / "privacy.html").read_text(encoding="utf-8")
    assert "search the web" in chat_page, "The chat page must say the AI can search the web"
    assert "Grounding with Bing" in privacy_text and "outside the Azure compliance boundary" in privacy_text, "Privacy notice must describe web search"
    chat_function = (ROOT / "api/src/functions/chat.js").read_text(encoding="utf-8")
    assert "web_search" in chat_function and "WEB_SEARCH_ENABLED" in chat_function, "Web search must stay behind its flag"
    headers = json.loads((SITE / "staticwebapp.config.json").read_text())["globalHeaders"]
    assert "https://dbak91-ai-playground.azurewebsites.net" in headers["Content-Security-Policy"]
    contact_page = (SITE / "index.html").read_text(encoding="utf-8")
    privacy_page = (SITE / "privacy.html").read_text(encoding="utf-8")
    assert 'name="email" type="email" maxlength="254" autocomplete="email" required' in contact_page
    assert "Azure Communication Services Email" in privacy_page
    for private in ["docs", "api", ".git", "src", "scripts", "David_Baker_CV (1).docx"]:
        assert not (SITE / private).exists(), f"Private material staged: {private}"
    print(f"Compliance checks passed for {len(pages)} public pages.")


if __name__ == "__main__":
    main()
