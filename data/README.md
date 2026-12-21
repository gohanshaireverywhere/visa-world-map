# Visa data

The website reads a single file, `docs/data/visa-data.json`, built by
`scripts/build_data.py`. This version is a **one-time snapshot**. This page
explains where the data comes from, its format, and how to replace the snapshot
with an automatic pipeline later.

## Sources

| What | Where | Maintained by |
|---|---|---|
| Visa requirement for every passport and destination pair (199 x 199) | `data/source/passport-index-matrix*.csv`, from [imorte/passport-index-data](https://github.com/imorte/passport-index-data) (MIT), scraped from passportindex.org | Upstream, snapshot dated **2026-02-17** |
| Shared visa areas (Schengen, CA-4, East Africa Tourist Visa, KAZA Univisa, planned GCC and SADC visas) | `data/curated/groups.json` | By hand, reviewed 2026-12-21 |
| Extra popup details: programme names, validity, allowed stay, official links | `data/curated/programs.json` | By hand, reviewed 2026-12-21 |

The earlier dataset [ilyankou/passport-index-dataset](https://github.com/ilyankou/passport-index-dataset)
was archived in January 2025 and points to the imorte repo as its successor.

**Known limits of the snapshot**

- Visa rules change often. Anything after 2026-02-17 is not reflected in the matrix.
- The matrix gives the requirement type and, for visa-free entries, the number of days.
  It has no visa validity, fees or processing times. Those come from `programs.json`,
  which only covers well-known programmes. Every other popup falls back to a general
  description of the category.
- Passport Index treats some special cases in its own way (for example dual rules
  for diplomatic passports are ignored; only ordinary passports are covered).
- The site is a guide, not legal advice. The popup always points to the official source where one is known.

## Output schema (`schemaVersion: 1`)

```jsonc
{
  "meta": { "schemaVersion": 1, "builtAt": "...", "source": { "name", "url", "license", "updated" } },
  "categories": [ { "id", "code", "label", "color", "description" } ],   // easiest to hardest
  "countries":  { "BRA": { "iso2": "BR", "name": "Brazil", "flag": "🇧🇷" } },
  "groups":     [ { "id", "name", "status", "members": ["AUT", ...], "associated": [...], "rule", "notes", "sources" } ],
  "programs":   { "USA": { "eta": { "name", "validity", "stay", "source" }, "*": {...} } },
  "requirements": { "BRA": { "FRA": "F90", "USA": "R", "BRA": "H" } }   // passport -> destination -> code
}
```

Requirement codes: a category letter plus an optional number of days.

| Code | Category | Map colour |
|---|---|---|
| `F` / `F90` | Visa free (for 90 days) | green `#22c55e` |
| `T` | eTA, an online travel authorisation | lime `#a3e635` |
| `A` | Visa on arrival | blue `#38bdf8` |
| `E` | e-Visa, applied for online | yellow `#facc15` |
| `R` | Visa required from an embassy | red `#ef4444` |
| `N` | No admission | purple `#7c3aed` |
| `H` | Own country | white |

`programs` keys are the category's long name as in the upstream data
(`"eta"`, `"e-visa"`, `"visa on arrival"`, `"visa required"`, `"visa free"`) or `"*"` for any.

## Refreshing the snapshot by hand

```bash
python3 scripts/build_data.py --fetch   # download latest upstream CSVs, rebuild
```

Then update `SOURCE_UPDATED` in the script to the upstream date, check the
printed category counts against the previous build, and commit both the CSVs
and the JSON.

## Making it automatic later

The site only depends on the output schema above, so any pipeline that writes
the same JSON can take over without touching the front end:

1. **Scheduled rebuild**: a GitHub Action on a weekly cron runs
   `build_data.py --fetch`, and opens a pull request when the JSON changes.
   The script already exits with an error if the upstream format breaks or
   a group references an unknown country, so bad data never ships silently.
2. **Richer details**: replace or extend `programs.json` with a source that has
   validity and fees per pair (for example a commercial API such as Sherpa or
   Timatic, or official government pages). Keep the same `programs` shape, or
   bump `schemaVersion` and teach the front end the new fields.
3. **Live API**: if the data needs to be fresher than a static file allows,
   serve the same JSON from an API endpoint and point the site's data URL at it.
