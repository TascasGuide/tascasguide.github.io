"""Round 3 merge: adds the verified new houses to src/data/places.json.

One-off, kept for provenance like build_data.py. A house enters only if its independent
verification (verify-*.json) says accept or accept-with-fixes; the verifier's fixes are applied,
and OVERRIDES holds the few edits made by hand afterwards.
"""
import json, re, sys, unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
R3 = ROOT / "research" / "round3"
PLACES = ROOT / "src" / "data" / "places.json"

PAIRS = [
    ("porto.json", "verify-porto-beiras.json"),
    ("beiras.json", "verify-porto-beiras.json"),
    ("tras-os-montes.json", "verify-tras-os-montes.json"),
    ("minho.json", "verify-minho-braga.json"),
    ("minho.json", "verify-minho-viana-galiza.json"),
    ("porto-2.json", "verify-porto-2a.json"),
    ("porto-2.json", "verify-porto-2b.json"),
]

# A Google rating is recorded only when the verifier read it on a page that labels a 5-point
# Google score with its review count (Wanderlog). GastroRanking's 10-point row is not used.
RATING_HOSTS = ("wanderlog.com",)

OVERRIDES = {
    'Adega Regional "A Tasquinha"': {"name": "Adega Regional A Tasquinha"},
    "Adega Regional Cavalinho": {
        "note": "Bifanas e vitela numa adega regional em Gondar, Amarante. Clientes falam de estacionamento amplo, com lugar para motas."
    },
    "A Cave": {
        "note": "Restaurante simples em Penamacor com menu completo ao almoço (8,50 € em 2026) e doses grandes. Segundo clientes não aceita reservas: convém chegar cedo."
    },
    "Caramelo": {
        "note": "Snack-bar e restaurante em Manteigas com dois pratos do dia e frango assado. Segundo clientes, a diária inclui bebida e café."
    },
    "Café Bosk": {
        "note": "Café-tasca de Covide, a caminho do Gerês, frequentado por gente da terra. Esplanada e cozinha caseira: almoça-se por cerca de 12 € com bebida e sobremesa."
    },
    "Café Bar Cubano": {
        "note": "Bar de família em Lobios, na estrada para a Portela do Homem e o Gerês. Menú del día completo por 14 € em 2026: entrada, prato, bebida, sobremesa e café."
    },
    "Curva 24": {"address": "Avenida da Europa, Edifício Tulipa II, Lote 31, 5000-557 Vila Real"},
    "A Cascata": {"approx": False},
}


def slug(t):
    t = unicodedata.normalize("NFKD", t).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", t).strip("-")


def town(city):
    return re.sub(r"\s*\(.*\)\s*$", "", city)


def cap(s):
    return s[:1].upper() + s[1:]


def build():
    out, seen = [], set()
    for area, verify in PAIRS:
        props = {x["name"]: x for x in json.loads((R3 / area).read_text())}
        for v in json.loads((R3 / verify).read_text()):
            p = props.get(v["name"])
            if p is None or not v["verdict"].startswith("accept") or v["name"] in seen:
                continue
            seen.add(v["name"])
            f = dict(v.get("fixes") or {})
            f.update(OVERRIDES.get(v["name"], {}))
            name = f.get("name", p["name"])
            city = f.get("city", p["city"])
            o = {"id": f"{slug(name)}-{slug(town(city))}", "name": name, "city": city, "region": p["region"]}
            if p.get("country"):
                o["country"] = p["country"]
            o["type"] = p["type"]
            o["price"] = f.get("price") or v.get("band") or p["price"]
            o["lat"] = round(f.get("lat", p["lat"]), 5)
            o["lon"] = round(f.get("lon", p["lon"]), 5)
            exact = "lat" in f and v["name"] in ("A Cave", "O Gil")  # moved onto the house's own OSM node
            approx = f["approx"] if "approx" in f else (p.get("approx", False) and not exact)
            if approx:
                o["approx"] = True
            address = f.get("address", p.get("address"))
            if address:
                o["address"] = address
            o["dishes"] = [cap(d) for d in f.get("dishes", p["dishes"])][:5]
            o["note"] = f.get("note", p["note"])
            src = v.get("ratingSource") or ""
            if v.get("rating") and v.get("reviews") and any(h in src for h in RATING_HOSTS):
                o["rating"], o["reviews"] = v["rating"], v["reviews"]
            for flag in ("special", "cashOnly", "bookAhead"):
                if f.get(flag, p.get(flag)) is True:
                    o[flag] = True
            o["checked"] = "2026-12"
            sources = [s for s in p.get("sources", []) if s.startswith("http")]
            if v.get("open2026", {}).get("url", "").startswith("http") and v["open2026"]["url"] not in sources:
                sources.append(v["open2026"]["url"])
            o["sources"] = sources[:3]
            out.append(o)
    return out


def main():
    new = build()
    places = json.loads(PLACES.read_text())
    ids = {x["id"] for x in places}
    clash = [x["id"] for x in new if x["id"] in ids]
    if clash:
        sys.exit(f"already in the guide: {clash}")
    if "--write" in sys.argv:
        lines = [json.dumps(x, ensure_ascii=False) for x in places + new]
        PLACES.write_text("[\n" + ",\n".join("  " + l for l in lines) + "\n]\n")
    for x in new:
        print(json.dumps(x, ensure_ascii=False))
    print(len(new), "new houses;", len(places) + len(new), "in all", file=sys.stderr)


if __name__ == "__main__":
    main()
