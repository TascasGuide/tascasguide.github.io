#!/usr/bin/env python3
"""Stage 3 backfill: practical info and high-confidence cash-only flags into src/data/places.json.

Reads the eight audit shards in this folder (one object per house, see BRIEF.md) and rewrites
places.json in place, one house per line, keys in schema order. Idempotent: running it twice
gives the same file.

Rules:
  1. Houses the audit found permanently closed are dropped.
  2. address, phone and closedDays come from the audit wherever it found one; a null keeps
     what the guide already had.
  3. lunchOnly is set only where the audit verified lunch-only hours (true); never false.
  4. cashOnly stays on the houses that already had it, and is added only where the audit found
     "cash-only" with high confidence. Medium/low/unknown evidence never marks a house.
  5. Prices are left as they are.
  6. Houses added after the audit (not in any shard) get their facts from MANUAL below.

Usage: python3 research/practical-audit/backfill.py
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
PLACES = HERE.parent.parent / "src" / "data" / "places.json"

SHARDS = [
    "out-porto-a.json",
    "out-porto-b-h.json",
    "out-braga.json",
    "out-aveiro.json",
    "out-viana-galiza.json",
    "out-braganca-guarda.json",
    "out-coimbra-vilareal.json",
    "out-viseu-cbranco-leiria.json",
]

CLOSED = {"tasca-dino-baiao", "tasquinha-do-queiros-coimbra"}

# Added to the guide after the audit ran; checked by hand.
MANUAL: dict[str, dict[str, str]] = {
    "bem-haja-nelas": {"phone": "+351 232 944 025", "closedDays": "Domingo ao jantar"},
}

# Same order as placeSchema in src/domain/schema.ts.
KEY_ORDER = [
    "id", "name", "city", "region", "country", "type", "price", "priceRange", "lat", "lon",
    "approx", "address", "phone", "dishes", "note", "rating", "reviews", "special", "cashOnly",
    "lunchOnly", "bookAhead", "closedDays", "checked", "sources",
]  # fmt: skip

# Cleanups for raw audit strings that would read awkwardly under a "Folga:" label.
CLOSED_DAYS_OVERRIDE: dict[str, str | None] = {
    "casa-primavera-taberna-soares-viana-do-castelo": "Terça",
    "restaurante-casa-o-frenazo-as-neves": "Segunda e terça, de julho a dezembro",
    "a-rodeira-mos": None,
}

PHONE = re.compile(r"^\+(?:351|34) \d{3} \d{3} \d{3}$")


def load_audit() -> dict[str, dict]:
    audit: dict[str, dict] = {}
    for name in SHARDS:
        for row in json.loads((HERE / name).read_text(encoding="utf-8")):
            if row["id"] in audit:
                sys.exit(f"{row['id']} appears in more than one shard")
            audit[row["id"]] = row
    return audit


def main() -> None:
    audit = load_audit()
    places = json.loads(PLACES.read_text(encoding="utf-8"))
    flagged = {p["id"] for p in places if p.get("cashOnly")}

    missing = {p["id"] for p in places} - audit.keys() - MANUAL.keys() - CLOSED
    if missing:
        sys.exit(f"no audit row for: {sorted(missing)}")
    signalled = {i for i, row in audit.items() if row.get("closedSigns")}
    if signalled != CLOSED:
        sys.exit(f"closed list out of date: audit says {sorted(signalled)}")

    out = []
    for place in places:
        pid = place["id"]
        if pid in CLOSED:
            continue
        facts = MANUAL.get(pid) or audit[pid]
        for key in ("address", "phone"):
            value = facts.get(key)
            if value:
                place[key] = value
        if pid in CLOSED_DAYS_OVERRIDE:
            override = CLOSED_DAYS_OVERRIDE[pid]
            if override:
                place["closedDays"] = override
            else:
                place.pop("closedDays", None)
        elif facts.get("closedDays"):
            place["closedDays"] = facts["closedDays"]
        if facts.get("lunchOnly") is True:
            place["lunchOnly"] = True
        cash_high = facts.get("payment") == "cash-only" and facts.get("paymentConfidence") == "high"
        if pid in flagged or cash_high:
            place["cashOnly"] = True
        if "phone" in place and not PHONE.match(place["phone"]):
            sys.exit(f"{pid}: bad phone {place['phone']!r}")
        unknown = set(place) - set(KEY_ORDER)
        if unknown:
            sys.exit(f"{pid}: unknown keys {sorted(unknown)}")
        out.append({key: place[key] for key in KEY_ORDER if key in place})

    lines = ",\n".join("  " + json.dumps(p, ensure_ascii=False) for p in out)
    PLACES.write_text(f"[\n{lines}\n]\n", encoding="utf-8")

    def count(key: str) -> int:
        return sum(1 for p in out if key in p)

    print(
        f"{len(out)} houses (dropped {len(places) - len(out)}): "
        f"address {count('address')}, phone {count('phone')}, closedDays {count('closedDays')}, "
        f"lunchOnly {count('lunchOnly')}, cashOnly {count('cashOnly')} (was {len(flagged)})"
    )


if __name__ == "__main__":
    main()
