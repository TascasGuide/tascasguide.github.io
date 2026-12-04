"""Rebuilds src/data/places.json: the legacy list plus the vetted research additions.

usage: python3 -I build_data.py <project-dir> [--geocheck]
"""
import json, math, re, sys, time, unicodedata, urllib.parse, urllib.request, os

root = sys.argv[1]
geocheck = "--geocheck" in sys.argv

def slug(t):
    t = unicodedata.normalize("NFKD", t).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", t).strip("-")

def town(city):
    return re.sub(r"\s*\(.*\)\s*$", "", city)

def split_dishes(text):
    """Split on commas, but not inside brackets and not inside a number like 2,30."""
    out, cur, depth = [], "", 0
    for i, ch in enumerate(text):
        if ch == "(": depth += 1
        if ch == ")": depth = max(0, depth - 1)
        between_digits = 0 < i < len(text) - 1 and text[i - 1].isdigit() and text[i + 1].isdigit()
        if ch == "," and depth == 0 and not between_digits:
            out.append(cur.strip()); cur = ""
        else:
            cur += ch
    out.append(cur.strip())
    return [d for d in out if d]

def km(a, b):
    R = 6371
    dlat = math.radians(b[0] - a[0]); dlon = math.radians(b[1] - a[1])
    s = math.sin(dlat / 2) ** 2 + math.cos(math.radians(a[0])) * math.cos(math.radians(b[0])) * math.sin(dlon / 2) ** 2
    return 2 * R * math.asin(math.sqrt(s))

# ---------- legacy ----------
html = open(os.path.join(root, "tascas-norte.html"), encoding="utf-8").read()
legacy = json.loads(re.search(r"const PLACES=(\[.*?\]);\n</script>", html, re.S).group(1))
places, seen = [], set()
for p in legacy:
    pid = slug(p["n"]) + "-" + slug(town(p["c"]))
    assert pid not in seen, pid; seen.add(pid)
    note = re.sub(r",? ?\d,\d★ em \d+ críticas", "", p["w"]).replace(" junto ao Bonjim", " no Porto")
    region = p["r"]
    if town(p["c"]) == "Cinfães": region = "Viseu"      # Cinfães is in Viseu district
    if town(p["c"]) == "Mealhada": region = "Aveiro"    # Mealhada is in Aveiro district
    o = {"id": pid, "name": p["n"], "city": p["c"], "region": region}
    if p.get("co"): o["country"] = p["co"]
    o.update({"type": p["t"], "price": p["p"], "lat": round(p["lat"], 5), "lon": round(p["lon"], 5)})
    if p.get("a"): o["approx"] = True
    o["dishes"] = split_dishes(p["d"])
    o["note"] = note
    if p.get("g"): o["rating"] = p["g"]; o["reviews"] = p["v"]
    if p.get("x"): o["special"] = True
    if re.search(r"só dinheiro", note, re.I): o["cashOnly"] = True
    if re.search(r"só por marcação|convém reservar", note, re.I): o["bookAhead"] = True
    o["checked"] = "2026-11"
    places.append(o)
n_legacy = len(places)

# ---------- research additions, curated ----------
curation = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "curation.json"), encoding="utf-8"))
DROP, PATCH = set(curation["drop"]), curation["patch"]
KEEP_KEYS = ["name", "city", "region", "country", "type", "price", "lat", "lon", "approx", "address", "dishes", "note", "rating", "reviews", "special", "cashOnly", "bookAhead"]
report = []
for fname in sorted(os.listdir(os.path.join(root, "research"))):
    if not fname.endswith(".json"): continue
    for c in json.load(open(os.path.join(root, "research", fname), encoding="utf-8")):
        key = f'{c["name"]}|{town(c["city"])}'
        if key in DROP: report.append(f"drop   {key}"); continue
        c = {**c, **PATCH.get(key, {})}
        if c.get("confidence") not in ("high", "medium"): report.append(f"lowconf {key}"); continue
        pid = slug(c["name"]) + "-" + slug(town(c["city"]))
        if pid in seen: report.append(f"DUP-ID {key}"); continue
        near = [(km((c["lat"], c["lon"]), (p["lat"], p["lon"])), p) for p in places]
        d, q = min(near, key=lambda t: t[0])
        if d < 0.06 and (slug(q["name"]) in slug(c["name"]) or slug(c["name"]) in slug(q["name"])):
            report.append(f"DUP-NEAR {key} ~ {q['name']} ({d*1000:.0f} m)"); continue
        seen.add(pid)
        o = {"id": pid}
        for k in KEEP_KEYS:
            if k in c and c[k] not in (None, False, ""): o[k] = c[k]
        o["lat"] = round(o["lat"], 5); o["lon"] = round(o["lon"], 5)
        if ("rating" in o) != ("reviews" in o): o.pop("rating", None); o.pop("reviews", None)
        o["checked"] = "2026-12"
        srcs = list(dict.fromkeys([*c.get("sources", []), *([c["ratingSource"]] if c.get("ratingSource") else [])]))
        o["sources"] = srcs
        o["_file"] = fname
        places.append(o)

new = places[n_legacy:]
# sanity: same-town neighbours and an independent re-geocode of the address
for o in new:
    same = [km((o["lat"], o["lon"]), (p["lat"], p["lon"])) for p in places[:n_legacy] if town(p["city"]) == town(o["city"])]
    flag = ""
    if same and min(same) > 12: flag += f" FAR-FROM-TOWN({min(same):.0f}km)"
    if geocheck and o.get("address"):
        url = "https://photon.komoot.io/api/?limit=1&q=" + urllib.parse.quote(o["address"])
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "tascas-datacheck/1.0"})
            feats = json.load(urllib.request.urlopen(req, timeout=15))["features"]
            if feats:
                lon, lat = feats[0]["geometry"]["coordinates"]
                d = km((o["lat"], o["lon"]), (lat, lon))
                flag += f" regeocode={d*1000:.0f}m" + (" !!" if d > (1.5 if o.get("approx") else 0.6) else "")
            else:
                flag += " regeocode=none"
        except Exception as e:
            flag += f" regeocode-error({type(e).__name__})"
        time.sleep(1.1)
    report.append(f"add    [{o['_file'][:-5]}] {o['name']} | {o['city']} | {o['region']}{flag}")
for o in places: o.pop("_file", None)

with open(os.path.join(root, "src/data/places.json"), "w", encoding="utf-8") as f:
    f.write("[\n" + ",\n".join("  " + json.dumps(o, ensure_ascii=False) for o in places) + "\n]\n")
print("\n".join(report)); print(f"legacy {n_legacy} + new {len(new)} = {len(places)}")
