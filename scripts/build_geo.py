#!/usr/bin/env python3
"""Build the country shapes for the globe from Natural Earth (public domain).

Usage:
    python3 scripts/build_geo.py [path/to/ne_50m_admin_0_countries.geojson]

Without a path it downloads the 1:50m file from the natural-earth-vector repo.
Writes docs/data/countries.geojson with only the properties the site uses:
    id        ISO3 code matching visa-data.json (or the Natural Earth code for
              territories that have no entry of their own)
    name      display name
    rulesOf   for territories whose entry rules are those of another country,
              the ISO3 of that country (e.g. Puerto Rico -> USA)
Coordinates are rounded to 2 decimals (about 1 km), which is plenty for a globe.
"""
import json
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "docs" / "data" / "countries.geojson"
URL = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_0_countries.geojson"

# Natural Earth codes that differ from the visa data's codes.
RENAME = {"KOS": "XKX", "PSX": "PSE", "SDS": "SSD"}
# Territories that follow another country's entry rules.
RULES_OF = {
    "PRI": "USA", "GUM": "USA", "VIR": "USA", "ASM": "USA", "MNP": "USA",
    "ALD": "FIN",
}
DROP = {"ATA"}  # Antarctica: no visa rules, and it clutters the south pole


def rnd(coords):
    if isinstance(coords[0], (int, float)):
        return [round(coords[0], 2), round(coords[1], 2)]
    return [rnd(c) for c in coords]


def main() -> None:
    if len(sys.argv) > 1:
        src = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    else:
        with urllib.request.urlopen(URL, timeout=120) as r:
            src = json.loads(r.read())
    data = json.loads((ROOT / "docs" / "data" / "visa-data.json").read_text(encoding="utf-8"))
    names = {k: v["name"] for k, v in data["countries"].items()}

    feats = []
    for f in src["features"]:
        p = f["properties"]
        code = RENAME.get(p["ADM0_A3"], p["ADM0_A3"])
        if code in DROP:
            continue
        props = {"id": code, "name": names.get(code, p["NAME_EN"] or p["NAME"])}
        if code in RULES_OF:
            props["rulesOf"] = RULES_OF[code]
        g = f["geometry"]
        feats.append({"type": "Feature", "properties": props,
                      "geometry": {"type": g["type"], "coordinates": rnd(g["coordinates"])}})

    missing = sorted(set(names) - {f["properties"]["id"] for f in feats})
    if missing:
        print("warning: no shape for", missing)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"type": "FeatureCollection", "features": feats},
                              ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"wrote {OUT.relative_to(ROOT)}: {len(feats)} shapes, {OUT.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
