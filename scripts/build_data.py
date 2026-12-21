#!/usr/bin/env python3
"""Build the site's visa data file from the Passport Index snapshot.

Usage:
    python3 scripts/build_data.py            # build from data/source/
    python3 scripts/build_data.py --fetch    # download the latest source first

Inputs
    data/source/passport-index-matrix-iso3.csv   requirement matrix, ISO3 codes
    data/source/passport-index-matrix-iso2.csv   same matrix, ISO2 codes (for flags)
    data/source/passport-index-matrix.csv        same matrix, English names
    data/curated/groups.json                     shared visa areas (Schengen, CA-4, ...)
    data/curated/programs.json                   extra per-destination details

Output
    docs/data/visa-data.json                   everything the website needs

The three matrix files share one row and column order, which is how codes,
ISO2 codes and names are paired. See data/README.md for the output schema.
"""
import argparse
import csv
import json
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "data" / "source"
CURATED = ROOT / "data" / "curated"
OUT = ROOT / "docs" / "data" / "visa-data.json"

SOURCE_REPO = "https://github.com/imorte/passport-index-data"
SOURCE_RAW = "https://raw.githubusercontent.com/imorte/passport-index-data/main/"
SOURCE_FILES = [
    "passport-index-matrix.csv",
    "passport-index-matrix-iso2.csv",
    "passport-index-matrix-iso3.csv",
]
# Date of the upstream snapshot used. Update this when re-fetching.
SOURCE_UPDATED = "2026-02-17"

# Requirement categories, ordered from easiest to hardest.
# 'code' is the one-letter key used in the compact requirements table.
CATEGORIES = [
    {"id": "visa-free", "code": "F", "label": "Visa free", "color": "#22c55e",
     "description": "No visa or pre-registration needed. Show your passport at the border."},
    {"id": "eta", "code": "T", "label": "eTA (online travel authorisation)", "color": "#a3e635",
     "description": "Not a visa: a quick online authorisation (like ESTA or the UK ETA) that you get before flying, usually approved within minutes or days."},
    {"id": "visa-on-arrival", "code": "A", "label": "Visa on arrival", "color": "#38bdf8",
     "description": "You get the visa at the airport or border when you arrive, often for a fee. Some countries also let you apply online in advance."},
    {"id": "e-visa", "code": "E", "label": "e-Visa (online visa)", "color": "#facc15",
     "description": "A full visa that you apply and pay for online before travelling. Processing takes from a few days to a few weeks."},
    {"id": "visa-required", "code": "R", "label": "Visa required (embassy)", "color": "#ef4444",
     "description": "You must apply for a visa at an embassy or consulate before travelling, usually with an appointment and supporting documents."},
    {"id": "no-admission", "code": "N", "label": "No admission", "color": "#7c3aed",
     "description": "Entry is currently not possible for holders of this passport, for example because of a travel ban or conflict."},
    {"id": "home", "code": "H", "label": "Your country", "color": "#f8fafc",
     "description": "The country that issued the selected passport."},
]
RAW_TO_CODE = {
    "visa free": "F",
    "eta": "T",
    "visa on arrival": "A",
    "e-visa": "E",
    "visa required": "R",
    "no admission": "N",
    "-1": "H",
}


def flag_emoji(iso2: str) -> str:
    return "".join(chr(0x1F1E6 + ord(c) - ord("A")) for c in iso2.upper())


def fetch() -> None:
    SRC.mkdir(parents=True, exist_ok=True)
    for name in SOURCE_FILES:
        print(f"downloading {name}")
        with urllib.request.urlopen(SOURCE_RAW + name, timeout=60) as r:
            (SRC / name).write_bytes(r.read())


def read_matrix(name: str) -> list[list[str]]:
    with open(SRC / name, newline="", encoding="utf-8") as f:
        return list(csv.reader(f))


def encode(raw: str) -> str:
    raw = raw.strip()
    if raw.isdigit():  # number of visa-free days
        return "F" + raw
    if raw in RAW_TO_CODE:
        return RAW_TO_CODE[raw]
    raise ValueError(f"unknown requirement value: {raw!r}")


def build() -> dict:
    iso3 = read_matrix("passport-index-matrix-iso3.csv")
    iso2 = read_matrix("passport-index-matrix-iso2.csv")
    names = read_matrix("passport-index-matrix.csv")

    # Pair codes and names using the shared column order.
    if not (len(iso3[0]) == len(iso2[0]) == len(names[0])):
        sys.exit("matrix headers differ in length; upstream format changed")
    countries = {}
    for c3, c2, nm in zip(iso3[0][1:], iso2[0][1:], names[0][1:]):
        countries[c3] = {"iso2": c2, "name": nm, "flag": flag_emoji(c2)}

    dests = iso3[0][1:]
    requirements = {}
    for row in iso3[1:]:
        passport, cells = row[0], row[1:]
        requirements[passport] = {d: encode(v) for d, v in zip(dests, cells) if v.strip()}

    groups = json.loads((CURATED / "groups.json").read_text(encoding="utf-8"))["groups"]
    programs = json.loads((CURATED / "programs.json").read_text(encoding="utf-8"))["programs"]

    # Sanity checks so a bad upstream update fails loudly instead of shipping.
    for g in groups:
        for m in g["members"] + g.get("associated", []):
            if m not in countries:
                sys.exit(f"group {g['id']}: unknown country {m}")
    for d in programs:
        if d not in countries:
            sys.exit(f"programs: unknown country {d}")
    if len(requirements) < 190:
        sys.exit(f"only {len(requirements)} passports; upstream looks broken")

    return {
        "meta": {
            "schemaVersion": 1,
            "builtAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "source": {
                "name": "Passport Index data (scraped from passportindex.org)",
                "url": SOURCE_REPO,
                "license": "MIT",
                "updated": SOURCE_UPDATED,
            },
            "codes": "Each requirement is a category code, optionally followed by a number of days. "
                     "F=visa free, T=eTA, A=visa on arrival, E=e-visa, R=visa required, "
                     "N=no admission, H=own country. Example: F90 = visa free for 90 days.",
        },
        "categories": CATEGORIES,
        "countries": countries,
        "groups": groups,
        "programs": programs,
        "requirements": requirements,
    }


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--fetch", action="store_true", help="download the latest upstream files first")
    args = ap.parse_args()
    if args.fetch:
        fetch()
    data = build()
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    counts: dict[str, int] = {}
    for dests in data["requirements"].values():
        for v in dests.values():
            counts[v[0]] = counts.get(v[0], 0) + 1
    print(f"wrote {OUT.relative_to(ROOT)}: {len(data['countries'])} countries, "
          f"{len(data['requirements'])} passports, {OUT.stat().st_size // 1024} KB")
    print("category counts:", dict(sorted(counts.items())))


if __name__ == "__main__":
    main()
