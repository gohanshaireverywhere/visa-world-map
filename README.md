# Visa world map

Pick the country that issued your passport and a 3D globe colours every
destination by its entry rule: visa free, eTA, visa on arrival, e-visa,
embassy visa or no admission. Click a country for allowed stay, validity and
official links. Shared visa areas such as Schengen light up together. Pick a second passport to
compare which one has the easier rule for each country.

## Run it

It is a static site with no build step:

```bash
cd docs
python3 -m http.server 8000   # then open http://localhost:8000
```

Add `#bra` to the URL to open with a passport selected, or `#bra-deu` to compare two passports.

## Layout

```
docs/                the website, served by GitHub Pages from this folder
  index.html, style.css, app.js
  data/visa-data.json      built by scripts/build_data.py
  data/countries.geojson   built by scripts/build_geo.py (Natural Earth 1:50m)
data/                source snapshot, hand-curated groups and programmes, data docs
scripts/             data build scripts (Python 3, standard library only)
BACKLOG.md           planned features
```

The globe uses [globe.gl](https://github.com/vasturiano/globe.gl) 2.46.2 from a CDN.
Flags are Unicode emoji, rendered with Google's Noto Color Emoji font so they
also show on Windows.

See [data/README.md](data/README.md) for sources, the data schema and how to
replace the one-time snapshot with an automatic pipeline.
