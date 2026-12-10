"""Stage only the explicitly public static files for Azure Static Web Apps."""

import json
import shutil
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parent.parent
OUTPUT = ROOT / ".site"
RULES = json.loads((ROOT / "public-site.json").read_text(encoding="utf-8"))
EXTENSIONS = set(RULES["extensions"])


def copy_file(relative: Path) -> None:
    source = ROOT / relative
    if not source.is_file() or source.is_symlink():
        raise ValueError(f"Expected public file is missing or is a symlink: {relative}")
    destination = OUTPUT / relative
    destination.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(source, destination)


class LocalLinks(HTMLParser):
    def __init__(self, page: Path) -> None:
        super().__init__()
        self.page = page

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        for attribute, value in attrs:
            if attribute not in {"href", "src"} or not value:
                continue
            url = urlsplit(value)
            if url.scheme or url.netloc or not url.path:
                continue
            base = OUTPUT if url.path.startswith("/") else self.page.parent
            path = (base / unquote(url.path).lstrip("/")).resolve()
            if path.is_dir():
                path = path / "index.html"
            if path.parent == (OUTPUT / "blog").resolve() and (ROOT / "blog-content" / f"{path.stem}.json").is_file():
                continue  # written later by scripts/prerender-blog.cjs
            if not path.is_relative_to(OUTPUT.resolve()) or not path.exists():
                raise ValueError(f"Public page {self.page.relative_to(OUTPUT)} has missing asset/link: {value}")


def main() -> None:
    if OUTPUT.exists():
        shutil.rmtree(OUTPUT)
    OUTPUT.mkdir()
    for name in RULES["files"]:
        if Path(name).name != name:
            raise ValueError(f"Public root file must be a filename: {name}")
        copy_file(Path(name))
    for name in RULES["directories"]:
        if Path(name).name != name or (ROOT / name).is_symlink():
            raise ValueError(f"Invalid public directory: {name}")
        for file in (ROOT / name).rglob("*"):
            relative = file.relative_to(ROOT)
            if file.is_symlink():
                raise ValueError(f"Public directory contains a symlink: {relative}")
            if file.is_file() and file.suffix.lower() in EXTENSIONS and not any(
                part.startswith(".") for part in relative.parts
            ):
                copy_file(relative)
    pages = list(OUTPUT.rglob("*.html"))
    for page in pages:
        LocalLinks(page).feed(page.read_text(encoding="utf-8"))
    print(f"Staged {sum(file.is_file() for file in OUTPUT.rglob('*'))} public files ({len(pages)} HTML pages) in {OUTPUT}")


if __name__ == "__main__":
    main()
