"""Print the private daily Learn2Sign usage counts. Needs the Azure CLI, signed in with `az login`."""

import argparse
import json
import shutil
import subprocess
import sys
from collections import defaultdict
from datetime import datetime, timedelta, timezone

ACCOUNT = "dbak91aifuncuk"
TABLE = "learn2signusage"
COLUMNS = [
    ("Day (UTC)", None),
    ("Visits", ["visit"]),
    ("Visitors", ["visitor"]),
    ("Reddit", ["visit-from-reddit"]),
    ("Dictionary", ["dictionary"]),
    ("Gate shown", ["gate-shown"]),
    ("Allowed", ["ads-allowed"]),
    ("Declined", ["ads-declined"]),
    ("Blocked", ["ads-blocked"]),
    ("Started", "start-"),
    ("Finished", "finish-"),
]


def query(filter_text):
    az = shutil.which("az")
    if not az:
        sys.exit("The Azure CLI was not found. Install it, then run: az login")
    rows, marker = [], []
    while True:
        result = subprocess.run(
            [az, "storage", "entity", "query", "--account-name", ACCOUNT, "--table-name", TABLE,
             "--auth-mode", "key", "--filter", filter_text, "--only-show-errors", "-o", "json", *marker],
            capture_output=True, text=True)
        if result.returncode:
            if "TableNotFound" in result.stderr or "ResourceNotFound" in result.stderr:
                sys.exit("Nothing has been counted yet.")
            sys.exit("Azure could not be read:\n" + result.stderr.strip())
        page = json.loads(result.stdout)
        rows += page.get("items", [])
        following = page.get("nextMarker") or {}
        if not following.get("nextpartitionkey"):
            return rows
        marker = ["--marker", "nextpartitionkey=" + following["nextpartitionkey"],
                  "nextrowkey=" + (following.get("nextrowkey") or "")]


def value(counts, events):
    if isinstance(events, list):
        return sum(counts.get(event, 0) for event in events)
    # "start-from-reddit" repeats sessions already counted under their own kind.
    return sum(count for event, count in counts.items() if event.startswith(events) and "-from-" not in event)


def number(raw):
    return int(raw["value"] if isinstance(raw, dict) else raw)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--days", type=int, default=14)
    args = parser.parse_args()
    today = datetime.now(timezone.utc).date()
    first = today - timedelta(days=max(1, args.days) - 1)
    days = defaultdict(lambda: defaultdict(int))
    for row in query(f"PartitionKey ge '{first}' and PartitionKey le '{today}'"):
        days[row["PartitionKey"]][row["RowKey"].split("~")[0]] += number(row["count"])

    if not days:
        sys.exit("Nothing has been counted in this period.")
    lines = [[name for name, _ in COLUMNS]]
    combined = defaultdict(int)
    for day in sorted(days, reverse=True):
        lines.append([day] + [str(value(days[day], events)) for _, events in COLUMNS[1:]])
        for event, count in days[day].items():
            combined[event] += count
    lines.append(["Total"] + [str(value(combined, events)) for _, events in COLUMNS[1:]])
    widths = [max(len(line[i]) for line in lines) for i in range(len(COLUMNS))]
    for line in lines:
        print("  ".join(cell.ljust(w) if i == 0 else cell.rjust(w) for i, (cell, w) in enumerate(zip(line, widths))))
    print("\nVisitors are counted once a day, so someone who returns tomorrow counts again.\n")
    for event in sorted(combined):
        print(f"{event:24} {combined[event]}")


if __name__ == "__main__":
    main()
