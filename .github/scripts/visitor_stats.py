"""Publish only daily totals and a rolling country breakdown from LibreCounter."""
import json
import re
import sys
from datetime import date, datetime, timezone
from pathlib import Path
from urllib.request import urlopen

HOST = "lmxue.github.io"


def count(value):
    if type(value) is not int or value < 0:
        raise ValueError("Invalid pageview count")
    return value


def summarize(raw, previous, now):
    total = count(raw["total"])
    countries = {}
    for key, value in raw.get("byCountry", {}).items():
        code = key.upper() if re.fullmatch("[a-zA-Z]{2}", key) else "-"
        countries[code] = countries.get(code, 0) + count(value)
    if sum(countries.values()) != total:
        raise ValueError("Incomplete geographic data")
    recent = {}
    for row in raw["byDay"]:
        day = date.fromisoformat(row["day"].removesuffix("-hidden")).isoformat()
        recent[day] = recent.get(day, 0) + count(row["value"])
    if sum(recent.values()) != total:
        raise ValueError("Incomplete daily data")
    # Reports overlap. Replace known days instead of adding the same visits twice.
    history = previous.get("byDay", {}).copy()
    if previous and previous["site"] != HOST:
        raise ValueError("Unexpected site in previous snapshot")
    if any(value < history.get(day, 0) for day, value in recent.items()):
        raise ValueError("Counter moved backwards, keeping the previous snapshot")
    history.update(recent)
    return {"site": HOST, "asOf": now.date().isoformat(), "byDay": history,
            "total": total, "byCountry": countries}


if __name__ == "__main__":
    dest = Path(sys.argv[1])
    previous = json.loads(dest.read_text()) if dest.exists() else {}
    with urlopen(f"https://librecounter.org/{HOST}/siteStats?days=30", timeout=30) as response:
        raw = json.load(response)
    summary = summarize(raw, previous, datetime.now(timezone.utc))
    dest.write_text(json.dumps(summary, sort_keys=True, indent=2) + "\n")
