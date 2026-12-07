"""Backfill priceRange and sources into src/data/places.json from the price audit.

One-off, kept for provenance like research/round3/merge.py.

- priceRange: the typical bill per person, without wine, as [low, high] in whole euros. From the
  price audit's decisions.json (the first pass, with the cross-check's figures where it ran) and,
  for the houses added in round 3, from their verification (priceLow/priceHigh).
- sources: for the November entries, which had none, up to three pages the audit actually read
  (cross-check evidence first), without search-engine redirect links.
"""
import json, sys
sys.dont_write_bytecode = True
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[2]
AUDIT = ROOT / "research" / "price-audit"
PLACES = ROOT / "src" / "data" / "places.json"
sys.path.insert(0, str(ROOT / "research" / "round3"))
import merge  # noqa: E402

SKIP_HOSTS = ("vertexaisearch.cloud.google.com",)
NOTES = {
    "o-tasco-regional-viana-do-castelo": "Petiscos, tábuas de enchidos e vinhos junto à costa, em Castelo do Neiva.",
}


def round3_ranges():
    out, seen = {}, set()
    for area, verify in merge.PAIRS:
        props = {x["name"]: x for x in json.loads((merge.R3 / area).read_text())}
        for v in json.loads((merge.R3 / verify).read_text()):
            p = props.get(v["name"])
            if p is None or not v["verdict"].startswith("accept") or v["name"] in seen:
                continue
            seen.add(v["name"])
            f = dict(v.get("fixes") or {})
            f.update(merge.OVERRIDES.get(v["name"], {}))
            pid = f"{merge.slug(f.get('name', p['name']))}-{merge.slug(merge.town(f.get('city', p['city'])))}"
            out[pid] = (v.get("priceLow"), v.get("priceHigh"))
    return out


def ranges():
    found = {}
    for pid, d in json.loads((AUDIT / "decisions.json").read_text()).items():
        found[pid] = (d.get("low"), d.get("high"))
    found.update(round3_ranges())
    clean = {}
    for pid, (low, high) in found.items():
        if isinstance(low, (int, float)) and isinstance(high, (int, float)) and 0 < low <= high:
            clean[pid] = [round(low), round(high)]
    return clean


def evidence_urls():
    urls = {}
    for pattern in ("check-out-*.json", "out-*.json"):
        for path in sorted(AUDIT.glob(pattern)):
            for entry in json.loads(path.read_text()):
                for ev in entry.get("evidence", []):
                    urls.setdefault(entry["id"], []).append(ev.get("url") or "")
    return urls


def usable(url):
    try:
        parsed = urlparse(url)
    except ValueError:
        return False
    return parsed.scheme in ("http", "https") and bool(parsed.hostname) and " " not in url and (
        parsed.hostname not in SKIP_HOSTS
    )


def main():
    places = json.loads(PLACES.read_text())
    price_ranges = ranges()
    urls = evidence_urls()
    out = []
    for place in places:
        o = {}
        for key, value in place.items():
            if key == "priceRange":
                continue
            o[key] = value
            if key == "price" and place["id"] in price_ranges:
                o["priceRange"] = price_ranges[place["id"]]
        if place["id"] in NOTES:
            o["note"] = NOTES[place["id"]]
        if not o.get("sources"):
            picked = []
            for url in urls.get(place["id"], []):
                if usable(url) and url not in picked:
                    picked.append(url)
            if picked:
                o["sources"] = picked[:3]
        out.append(o)
    lines = [json.dumps(x, ensure_ascii=False) for x in out]
    PLACES.write_text("[\n" + ",\n".join("  " + line for line in lines) + "\n]\n")
    print(
        sum(1 for x in out if "priceRange" in x), "with priceRange;",
        sum(1 for x in out if x.get("sources")), "with sources;", len(out), "in all",
        file=sys.stderr,
    )


if __name__ == "__main__":
    main()
