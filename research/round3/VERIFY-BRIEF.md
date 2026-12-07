# Round 3 — verification brief

Read `BRIEF.md` in this folder first: it sets the rules a new house must pass to enter the
"Tascas do Norte" guide. Another researcher proposed the houses in your input file. Before a
house is published, someone who did not propose it must confirm it. That is you. You research
and report; you do not edit the guide or the input file.

For each house, check independently, from pages you open in this session:

1. **It exists, at that address, under that name.** Watch for namesakes in other towns.
2. **It is open now.** Find a 2026 review, post, article or listing update that is clearly
   about this house. A page that says it closed must also be clearly about this house.
3. **Price.** Find for yourself what a normal meal costs per person (definition in `BRIEF.md`).
   Do not count GastroRanking's price field or Guia Repsol's bracket; tier symbols alone are
   not evidence. Note that review dates on cardapio.menu are often import dates, not visit
   dates. If the only evidence is one undated figure, say so.
4. **Fit.** Traditional, local, not chef-led, not Michelin-listed, not a chain or group, not a
   hotel restaurant, not a tourist trap.
5. **Coordinates.** Reverse-geocode the proposed point with Nominatim
   (`curl -s -A "tascas-research/1.0" "https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=<lat>&lon=<lon>"`,
   at most one request per second, never in parallel) and confirm it falls in the right town
   and, where the address has a street, on or beside that street. If you can find a better
   point (the house itself in OSM, or the right street), give it.
6. **Google rating**, only if a page explicitly shows the Google rating and review count
   (Google itself, Wanderlog, or Restaurant Guru's "Google" row). Otherwise leave it out.
7. **The dishes and the note**: are they supported by a source? Flag anything that is not.

Every fact you write must come from a page or search result you saw in this session. Never
fill a field from memory or by estimate. Quote the page's own words in `says`.

## Verdicts

- `accept`: passes every check.
- `accept-with-fixes`: passes once the corrections you list are made (address, coordinates,
  band, a dish, the note).
- `reject`: fails a rule. Say which: `closed`, `not-open-2026`, `too-dear`, `no-price-evidence`,
  `not-a-fit`, `cannot-place`, `duplicate`, `does-not-exist`.
- `unsure`: you could not settle it. Say what is missing.

## Output file

A JSON array at the output path named in your task, one object per input house, input order:

```json
{
  "name": "Casa Exemplo",
  "city": "Seia",
  "verdict": "accept-with-fixes",
  "rejectReason": "",
  "open2026": { "url": "https://…", "says": "Google review dated 12/09/2026: …" },
  "priceLow": 9, "priceHigh": 14, "band": 1,
  "priceEvidence": [ { "url": "https://…", "year": 2026, "says": "…" } ],
  "coordsOk": true,
  "reverseGeocode": "Rua X, Seia, Guarda, Portugal",
  "fixes": { "lat": 40.41, "lon": -7.70, "address": "…", "price": 2, "dishes": ["…"], "note": "…" },
  "rating": 4.5, "reviews": 812, "ratingSource": "https://…",
  "comment": "One or two plain English sentences."
}
```

Leave out `fixes` keys that need no change, and leave out `rating`, `reviews` and
`ratingSource` when no page shows the Google figures. Text in `fixes.note` and `fixes.dishes`
is European Portuguese. Save the file as you go and check it parses:
`node -e "JSON.parse(require('fs').readFileSync(process.argv[1],'utf8'))" <file>`

Do not edit any other file. Do not commit. Apart from a `web-fetch` agent for reading pages,
do not start subagents.

## Final report

Start with: model used, why, and tokens or cost if visible. Then one line per house: verdict
and the facts that decided it. Then what you could not settle.
