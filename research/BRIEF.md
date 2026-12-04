# Research brief — new places for "Tascas do Norte"

"Tascas do Norte" is a Portuguese guide to cheap, traditional, non-touristy places to eat
(tascas, adegas, tabernas, casas de pasto, bifana/sandes counters, cachorrinho/francesinha
snack-bars, grill houses) from Coimbra northwards, plus a few just across the Galician border.

The current list is `src/data/places.json` (159 places). Read it
first: you must NOT propose anything already in it (same house under a slightly different name
counts as a duplicate).

## Your job
Find NEW real places in your assigned area and write them to the JSON file named in your task.
Quality over quantity. A short list of solid, verified places beats a long shaky one.

## Hard rules — accuracy
- Never invent or guess a place, a coordinate, a rating, a dish or an address. Every fact must
  come from a page you actually opened or a search result you actually saw in this session.
  Your own memory is only a source of *candidates to look up*, never of facts.
- Each place needs at least one source URL you actually saw that shows it exists and what it serves, and
  evidence it is still open (a 2025–2026 article/review/listing, or an active listing with
  recent reviews). If you find signs it closed, drop it. If you cannot tell, drop it.
- Fit: traditional, local clientele, a meal for roughly €5–25 per person. No fine dining, no
  tourist traps, no chains, no hotel restaurants. Mostly price tier 1 or 2.
- Coordinates: geocode with OpenStreetMap Nominatim, e.g.
  `curl -s -A "tascas-research/1.0" "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=3&countrycodes=pt&q=<url-encoded name or address>"`
  Max 1 request per second (sleep 1.1 between calls), never in parallel. Try the house name +
  town first; if OSM does not know the house, geocode its street address (street + number +
  town) and set `"approx": true` when you only got street-level or worse. Sanity-check that the
  result is in the right town. If you cannot place it within the right street, drop the place.
- Google rating: fill `rating` (one decimal) and `reviews` (integer) ONLY if a page explicitly
  shows the *Google* rating and review count (Google itself, or an aggregator that labels it as
  Google's, e.g. Restaurant Guru's "Google" row, Wanderlog). Put that page in `ratingSource`.
  TripAdvisor/TheFork/Zomato scores are NOT Google ratings — do not put them in `rating`.
  If you cannot find it, omit both fields. Do not estimate.

## Output file
A JSON array. Text fields in European Portuguese (pt-PT), same voice as the existing `note`
texts (short, concrete, no hype, max ~200 characters). Schema per item:

```json
{
  "name": "Casa Exemplo",
  "city": "Porto",                      // town; "(Parish)" suffix allowed, as in the existing data
  "region": "Porto",                    // district: Porto, Braga, Viana do Castelo, Vila Real, Bragança, Aveiro, Coimbra, Viseu, Guarda, Castelo Branco, Leiria — or "Galiza"
  "country": "Espanha",                 // only for Galiza, otherwise omit
  "type": "tasca",                      // tasca | sandes | cachorro | peixe | carne | regional (see existing data for usage; "cachorro" = cachorrinhos & francesinhas)
  "price": 1,                           // 1 = cheap (~≤12€), 2 = medium (~12–25€), 3 = dearer
  "lat": 41.14812, "lon": -8.64935,     // 5 decimals
  "approx": true,                       // only when street-level; otherwise omit
  "address": "Rua X 12, 4000-000 Porto",
  "dishes": ["Bifana", "caldo verde"],  // 2–4 things to order, sourced
  "note": "Why go, in one or two short sentences.",
  "rating": 4.6, "reviews": 1234, "ratingSource": "https://…",   // optional, see rule above
  "special": true,                      // only for a genuinely unusual experience; otherwise omit
  "cashOnly": true, "bookAhead": true,  // only when a source says so; otherwise omit
  "sources": ["https://…", "https://…"],
  "confidence": "high"                  // high | medium — drop anything lower
}
```

Validate the file parses as JSON before you finish (`node -e "JSON.parse(require('fs').readFileSync(process.argv[1],'utf8'))" <file>`).
Do not edit any other file in the project. Do not start subagents.

## Final report
Start with: model used, why. Then: how many candidates you looked at, how many you kept,
which ones you dropped and why (closed / could not verify / duplicate / not a fit), and any
facts you are less than sure about. Be plain about gaps — an honest "could not verify" is
worth more than a filled field.
