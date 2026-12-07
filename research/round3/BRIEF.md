# Research brief, round 3 — new houses for "Tascas do Norte"

"Tascas do Norte" is a Portuguese guide to cheap, traditional, non-touristy places to eat
(tascas, adegas, tabernas, casas de pasto, bifana and sandes counters, cachorrinho and
francesinha snack-bars, grill houses) from Coimbra northwards, plus a few just across the
Galician border. Many of its readers are groups of motorcyclists on weekend rides who want an
honest lunch on the road.

Its promise is that a meal costs, as a rule, between 5 and 25 € per person without wine. An
audit has just found houses in the guide that cost more than that, because their prices were
never checked. They are being removed. This round must not repeat the mistake: **a house
without price evidence in euros does not get in.**

The current list is `src/data/places.json` (202 houses). Read
it first: do not propose anything already in it (the same house under a slightly different
name counts as a duplicate). Also read
`research/round3/excluded.json`: houses already removed. Do
not propose those either.

## Your job

Find NEW real houses in your assigned area and write them to the JSON file named in your
task. Quality over quantity: eight solid, verified houses beat twenty shaky ones.

Where to look first:

- Towns and villages on or near the guide's riding roads, where a group can stop for lunch:
  N222 Régua–Pinhão, N2 Chaves–Vila Real (and the N2 further south to Viseu and Góis),
  N103 Braga–Chaves–Bragança, N304 Campeã–Mondim de Basto, N308-1 Rio Caldo–Portela do Homem,
  N108 Porto–Régua, N339/N338 Seia–Covilhã, N15 Amarante–Parada de Cunhos.
- Parts of your area where the guide is thin (your task names them).
- Houses with room and parking for a group are a plus; say so in `note` when a source says so.

Good sources of candidates: Portuguese press lists of tascas and "onde comer bem e barato"
(Time Out, NiT, Evasões, Público/Fugas, Observador, Visão, Boa Cama Boa Mesa, local papers),
municipal tourism sites, the "Tabernas do Alto Tâmega" and similar local taberna routes,
motorcycle club and forum threads about where to eat on a ride, and "Hoje Há Cozido"-style
blogs. Your own memory is only a source of candidates to look up, never of facts.

## Hard rules — accuracy

- Never invent or guess a house, a coordinate, a rating, a dish, a price or an address. Every
  fact must come from a page you opened or a search result you saw in this session.
- **Exists and is open:** each house needs at least one source URL that shows it exists and
  what it serves, and evidence it is open now: a 2026 article, post or review, or an active
  listing with reviews from 2026. Signs it closed: drop it. Cannot tell: drop it. A directory
  page with no dates proves nothing either way.
- **Fit:** traditional food, local clientele. No fine dining, no chef-led or "author"
  restaurants, no Michelin-listed houses, no tourist traps, no chains or restaurant groups, no
  hotel restaurants.
- **Price:** a normal meal must cost 25 € per person or less, without wine. A normal meal is
  what one person typically pays for a full meal the way locals eat there: a main dish (or a
  share of the usual shared dishes) with soup or a starter or a dessert, a soft drink, beer or
  a glass of house wine, and coffee. For sandwich and bifana counters it is a sandwich or two
  and a drink. Judge by what most visitors pay, not by the cheapest lunch menu alone.
  - Each house needs price evidence **in euros**, from 2024–2026: a menu with prices (own
    site, Facebook, Instagram, TheFork, Uber Eats, Glovo, a dated menu photo), or what Google
    reviewers report paying per person (as shown on Google, Restaurant Guru or cardapio.menu),
    or a recent press article with prices. Two independent indications are the aim; one clear,
    recent one is the minimum.
  - Do not count GastroRanking's price field (it shows "30–45 €" for almost everything) or
    Guia Repsol's bracket (it runs high). Tier symbols alone ("$$", "€€", "moderate") are not
    evidence.
  - If the evidence puts a normal meal above 25 €, or straddles 25 €, drop the house. If you
    find no euro figure, drop it.
  - Band: `1` when a normal meal is up to about 12 €, `2` when it is about 12–25 €.
- **Coordinates:** geocode with OpenStreetMap Nominatim, e.g.
  `curl -s -A "tascas-research/1.0" "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=3&countrycodes=pt&q=<url-encoded name or address>"`
  (use `countrycodes=es` for Galicia). At most one request per second (sleep 1.1 between
  calls), never in parallel. Try the house name plus town first; if OSM does not know the
  house, geocode its street address and set `"approx": true` when you only got street level or
  worse. Check the result is in the right town. If you cannot place it within the right
  street, drop the house.
- **Google rating:** fill `rating` (one decimal) and `reviews` (integer) only if a page
  explicitly shows the Google rating and review count (Google itself, or an aggregator that
  labels it as Google's, such as Wanderlog or Restaurant Guru's "Google" row). Put that page in
  `ratingSource`. Tripadvisor, TheFork and Zomato scores are not Google ratings. If you cannot
  find it, omit both fields.

## Opening pages

Search-result summaries are rarely enough; the figures are on the pages. Use a web-fetch tool
if you have one, the `web-fetch` agent type if your session offers it (allowed: reading a page
with it is ordinary tool use), or `curl -sL -A "Mozilla/5.0" <url>` from the shell. Restaurant
Guru and Tripadvisor often refuse automated fetches; when they do, use the extract your search
tool returns and say so in the evidence. Do not hammer one site.

## Output file

A JSON array. Text fields in European Portuguese (pt-PT), in the voice of the existing `note`
texts: short, concrete, no hype, at most about 200 characters. Schema per item:

```json
{
  "name": "Casa Exemplo",
  "city": "Porto",                      // town; "(Parish)" suffix allowed, as in the existing data
  "region": "Porto",                    // district: Porto, Braga, Viana do Castelo, Vila Real, Bragança, Aveiro, Coimbra, Viseu, Guarda, Castelo Branco, Leiria — or "Galiza"
  "country": "Espanha",                 // only for Galiza, otherwise omit
  "type": "tasca",                      // tasca | sandes | cachorro | peixe | carne | regional (see the existing data for usage)
  "price": 1,                           // 1 or 2, see the price rule
  "priceLow": 9, "priceHigh": 13,       // your reading of a normal meal per person, in euros
  "priceEvidence": [
    { "url": "https://…", "year": 2026, "says": "Menu no Facebook: diária 9 €, posta 14 €, sobremesa 2,50 €" }
  ],
  "lat": 41.14812, "lon": -8.64935,     // 5 decimals
  "approx": true,                       // only when street level; otherwise omit
  "address": "Rua X 12, 4000-000 Porto",
  "dishes": ["Bifana", "caldo verde"],  // 2–4 things to order, sourced
  "note": "Porque ir, numa ou duas frases curtas.",
  "rating": 4.6, "reviews": 1234, "ratingSource": "https://…",   // optional, see rule above
  "special": true,                      // only for a genuinely unusual experience; otherwise omit
  "cashOnly": true, "bookAhead": true,  // only when a source says so; otherwise omit
  "openEvidence": "https://…",          // the page that shows it is open in 2026
  "nearRoad": "N222",                   // only when it is on or within a few km of one of the riding roads above
  "sources": ["https://…", "https://…"],
  "confidence": "high"                  // high | medium — drop anything lower
}
```

Save the file as you go. Check it parses before you finish:
`node -e "JSON.parse(require('fs').readFileSync(process.argv[1],'utf8'))" <file>`

Do not edit any other file in the project. Do not commit. Apart from a `web-fetch` agent for
reading pages, do not start subagents.

## Final report

Start with: model used, why, and tokens or cost if visible. Then: how many candidates you
looked at; how many you kept; which you dropped and why (closed / could not verify / no price
evidence / too dear / duplicate / not a fit); and any facts you are less than sure about. An
honest "could not verify" is worth more than a filled field.
