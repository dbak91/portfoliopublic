"""Build and validate the cleared, browser-sized Learn2Sign catalogue.

The Android repository deliberately contains candidate sources as well as released
sources.  This script is the web release boundary: only allow-listed licences with
no outstanding clearance marker can enter the portfolio deployment.
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
from collections import Counter
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parent.parent
DEFAULT_OUTPUT = ROOT / "projects" / "Learn2Sign"
DEFAULT_SOURCE = ROOT.parent / "Learn2Sign"

# Cleared single-sign and short-phrase clips. licensed-signs holds per-video CC BY
# single-sign/single-phrase YouTube recordings with licence evidence recorded in
# its *-provenance.json file. Subtitle-timed clips from longer recordings
# (bsl-corpus-clips.json), long-form licensed-recordings.json, and the BSL Corpus
# lexical-elicitation pack stay excluded pending manual sign-boundary review.
WEB_MANIFESTS = (
    "sign-monkey.json",
    "open-pack.json",
    "osf-iconicity.json",
    "osf-priming.json",
    "licensed-signs.json",
)
ALLOWED_LICENCES = {
    "CC-BY",
    "CC-BY-4.0",
    "CC-BY-SA-4.0",
    "CC-BY-SA-3.0",
    "CC0-1.0",
    "Public-Domain",
}
PENDING_SOURCE_MARKERS = ("bsldict",)


def read_json_with_comments(path: Path) -> Any:
    """Read the repo's JSON manifests, which may contain whole-line // comments."""
    text = "\n".join(
        line for line in path.read_text(encoding="utf-8-sig").splitlines()
        if not line.lstrip().startswith("//")
    )
    return json.loads(text)


def field(row: dict[str, Any], name: str, default: Any = None) -> Any:
    wanted = name.casefold()
    for key, value in row.items():
        if key.casefold() == wanted:
            return value
    return default


def normalise(value: Any) -> str:
    return re.sub(r"[^a-z0-9]+", " ", str(value or "").casefold()).strip()


def is_cleared(row: dict[str, Any]) -> bool:
    licence = str(field(row, "Licence", ""))
    clearance = field(row, "Clearance")
    haystack = " ".join(
        str(field(row, key, "")) for key in ("Source", "SourceUrl", "Media", "Poster")
    ).casefold()
    return (
        licence in ALLOWED_LICENCES
        and clearance in (None, "")
        and not any(marker in haystack for marker in PENDING_SOURCE_MARKERS)
    )


def canonical_row(row: dict[str, Any]) -> dict[str, Any]:
    result = {
        "Gloss": str(field(row, "Gloss", "")).strip(),
        "Media": str(field(row, "Media", "")).strip(),
        "Poster": str(field(row, "Poster", "")).strip(),
        "Source": str(field(row, "Source", "")).strip(),
        "Licence": str(field(row, "Licence", "")).strip(),
        "Creator": str(field(row, "Creator", "")).strip(),
        "SourceUrl": str(field(row, "SourceUrl", "")).strip(),
        "VariantId": str(field(row, "VariantId", "")).strip(),
        "Clearance": None,
    }
    aliases = field(row, "Aliases", []) or []
    result["Aliases"] = sorted({str(alias).strip() for alias in aliases if str(alias).strip()})
    return result


def source_asset(source: Path, relative: str) -> Path:
    path = (source / "Packs" / relative).resolve()
    packs = (source / "Packs").resolve()
    if not path.is_relative_to(packs):
        raise ValueError(f"Asset escapes Packs: {relative}")
    return path


def collect_words(source: Path) -> list[dict[str, Any]]:
    selected: dict[str, dict[str, Any]] = {}
    aliases: dict[str, set[str]] = {}
    for manifest_name in WEB_MANIFESTS:
        manifest = read_json_with_comments(source / "Data" / manifest_name)
        for raw in manifest:
            if not is_cleared(raw):
                continue
            row = canonical_row(raw)
            key = normalise(row["Gloss"])
            # Alphabet and 1–19 are supplied by the smaller, separately credited basics pack.
            if not key or (len(key) == 1 and key.isalpha()) or (key.isdigit() and 1 <= int(key) <= 19):
                continue
            if Path(row["Media"]).suffix.casefold() != ".mp4" or not row["Poster"]:
                continue
            media = source_asset(source, row["Media"])
            poster = source_asset(source, row["Poster"])
            if not media.is_file() or not poster.is_file():
                raise FileNotFoundError(f"Missing cleared asset for {row['Gloss']}: {media} / {poster}")
            aliases.setdefault(key, set()).update(row["Aliases"])
            if key not in selected:
                selected[key] = row

    for key, row in selected.items():
        row["Aliases"] = sorted(aliases[key] - {row["Gloss"]}, key=str.casefold)
    return sorted(selected.values(), key=lambda item: normalise(item["Gloss"]))


def collect_basics(source: Path) -> dict[str, list[dict[str, Any]]]:
    rows = [canonical_row(row) for row in read_json_with_comments(source / "Data" / "signs.json") if is_cleared(row)]
    letters: list[dict[str, Any]] = []
    numbers: list[dict[str, Any]] = []
    for row in rows:
        key = normalise(row["Gloss"])
        suffix = Path(row["Media"]).suffix.casefold()
        if len(key) == 1 and key.isalpha() and suffix == ".svg":
            letters.append(row)
        elif key.isdigit() and 1 <= int(key) <= 19 and suffix == ".mp4" and row["Poster"]:
            numbers.append(row)
    letters.sort(key=lambda item: item["Gloss"])
    numbers.sort(key=lambda item: int(item["Gloss"]))
    if len(letters) != 26 or len(numbers) != 19:
        raise ValueError(f"Expected 26 cleared letters and 19 cleared numbers; found {len(letters)} and {len(numbers)}")
    return {"letters": letters, "numbers": numbers}


def copy_unique(source: Path, destination: Path, rows: list[dict[str, Any]], media_folder: str) -> None:
    seen: dict[str, Path] = {}
    target = destination / "media" / media_folder
    target.mkdir(parents=True, exist_ok=True)
    for row in rows:
        for key in ("Media", "Poster"):
            relative = row.get(key, "")
            if not relative:
                continue
            asset = source_asset(source, relative)
            name = asset.name
            previous = seen.get(name.casefold())
            if previous and previous != asset:
                raise ValueError(f"Filename collision in {media_folder}: {previous} and {asset}")
            seen[name.casefold()] = asset
            shutil.copy2(asset, target / name)


def available_names(words: list[dict[str, Any]]) -> dict[str, str]:
    available: dict[str, str] = {}
    for row in words:
        gloss = row["Gloss"]
        available[normalise(gloss)] = gloss
        for alias in row.get("Aliases", []):
            available.setdefault(normalise(alias), gloss)
    return available


def prune_collections(source: Path, filename: str, words: list[dict[str, Any]], basics: dict[str, list[dict[str, Any]]]) -> list[dict[str, Any]]:
    available = available_names(words)
    basic_names = {
        normalise(row["Gloss"]): row["Gloss"]
        for group in basics.values() for row in group
    }
    result: list[dict[str, Any]] = []
    for collection in read_json_with_comments(source / "Data" / filename):
        mapped: list[str] = []
        seen: set[str] = set()
        for requested in collection.get("Words", []):
            key = normalise(requested)
            canonical = available.get(key) or basic_names.get(key)
            if canonical and normalise(canonical) not in seen:
                mapped.append(canonical)
                seen.add(normalise(canonical))
        if mapped:
            copy = dict(collection)
            copy["Words"] = mapped
            result.append(copy)
    return result


def write_json(path: Path, value: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def build(source: Path, output: Path) -> None:
    source = source.resolve()
    output = output.resolve()
    if not (source / "Data" / "sign-monkey.json").is_file():
        raise ValueError(f"Learn2Sign source repository not found at {source}")
    if output == ROOT.resolve() or not output.is_relative_to(ROOT.resolve()):
        raise ValueError(f"Output must stay inside the portfolio repository: {output}")

    for name in ("data", "media"):
        generated = output / name
        if generated.exists():
            shutil.rmtree(generated)

    words = collect_words(source)
    basics = collect_basics(source)
    copy_unique(source, output, words, "words")
    copy_unique(source, output, basics["letters"], "letters")
    copy_unique(source, output, basics["numbers"], "numbers")

    categories = prune_collections(source, "categories.json", words, basics)
    plans = prune_collections(source, "learning-plans.json", words, basics)
    write_json(output / "data" / "signs.json", words)
    write_json(output / "data" / "basics.json", basics)
    write_json(output / "data" / "categories.json", categories)
    write_json(output / "data" / "learning-plans.json", plans)
    write_json(output / "data" / "clearance-report.json", {
        "policy": "Commercially cleared sources only; pending/candidate sources are excluded.",
        "manifests": list(WEB_MANIFESTS),
        "excludedCandidateSources": [
            "bsldict-pilot.json",
            "subsign-gaps.json (unaudited)",
            "bsl-corpus-clips.json (unverified subtitle-timed clips)",
        ],
        "wordVideos": len(words),
        "letters": len(basics["letters"]),
        "numbers": len(basics["numbers"]),
        "licences": dict(sorted(Counter(row["Licence"] for row in words + basics["letters"] + basics["numbers"]).items())),
    })
    check(output)


def check(output: Path) -> None:
    output = output.resolve()
    words = json.loads((output / "data" / "signs.json").read_text(encoding="utf-8"))
    basics = json.loads((output / "data" / "basics.json").read_text(encoding="utf-8"))
    if len(basics.get("letters", [])) != 26 or len(basics.get("numbers", [])) != 19:
        raise ValueError("Generated basics must contain A–Z and numbers 1–19")

    all_rows = words + basics["letters"] + basics["numbers"]
    available = available_names(words)
    available.update({normalise(row["Gloss"]): row["Gloss"] for group in basics.values() for row in group})
    for row in all_rows:
        if row.get("Licence") not in ALLOWED_LICENCES or row.get("Clearance") not in (None, ""):
            raise ValueError(f"Uncleared row in web catalogue: {row.get('Gloss')}")
        encoded = json.dumps(row, ensure_ascii=False).casefold()
        if any(marker in encoded for marker in PENDING_SOURCE_MARKERS):
            raise ValueError(f"Pending source leaked into web catalogue: {row.get('Gloss')}")
        folder = "letters" if row in basics["letters"] else "numbers" if row in basics["numbers"] else "words"
        for key in ("Media", "Poster"):
            relative = row.get(key, "")
            if relative and not (output / "media" / folder / Path(relative).name).is_file():
                raise FileNotFoundError(f"Generated asset is missing for {row.get('Gloss')}: {relative}")

    for filename in ("categories.json", "learning-plans.json"):
        collections = json.loads((output / "data" / filename).read_text(encoding="utf-8"))
        for collection in collections:
            missing = [word for word in collection["Words"] if normalise(word) not in available]
            if missing:
                raise ValueError(f"{filename} / {collection['Name']} contains unavailable entries: {missing}")

    print(
        f"Learn2Sign web clearance check passed: {len(words)} word videos, "
        f"{len(basics['letters'])} letters and {len(basics['numbers'])} numbers."
    )


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", type=Path, default=DEFAULT_SOURCE)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--check", action="store_true", help="Validate existing output without rebuilding it")
    args = parser.parse_args()
    if args.check:
        check(args.output)
    else:
        build(args.source, args.output)


if __name__ == "__main__":
    main()
