# Price audit brief — "Tascas do Norte"

"Tascas do Norte" is a Portuguese guide to cheap, traditional places to eat (tascas, adegas,
tabernas, casas de pasto, bifana counters, grill houses) from Coimbra northwards, plus a few in
Galicia. Its promise to readers is that a meal costs, as a rule, between 5 and 25 € per person,
without wine. Each house carries a price band:

- `1` = a normal meal costs up to about 12 € per person
- `2` = about 12 to 25 € per person
- anything that normally costs more than about 25 € per person does not belong in the guide

The bands were never checked house by house, and one house marked `2` turned out to cost
30–50 € per person. Your job is to check every house in your input file against current price
evidence on the web. You only research and report. You do not edit the guide.

## What "a normal meal" means

What one person typically pays there for a full meal the way locals eat it: a main dish (or a
share of the usual shared dishes), with soup or a starter or a dessert, a soft drink, beer or
house wine by the glass, and coffee. Not the cheapest possible snack, and not a blow-out with
bottled wine and seafood platters. If a house has a cheap weekday lunch menu but a normal
dinner there costs clearly more, judge by what most visitors pay and record both figures.
For sandwich, bifana and cachorrinho counters, a normal meal is a sandwich or two and a drink.

## Evidence, in order of preference

1. The house's own menu with prices: its website, its Facebook or Instagram page, or a dated
   photo of the menu on an aggregator. Note the date or year of the menu when you can see it.
2. The "price per person" brackets that Google reviewers report (for example "10–20 €"),
   read on Google itself or on a site that reproduces them (Restaurant Guru, Wanderlog).
3. Average price given by TheFork, Zomato, Tripadvisor, or a Portuguese press article
   (Time Out, Público, Visão, Evasões, NiT, Boa Cama Boa Mesa, Observador), with its year.
4. Individual reviews from 2024–2026 that state what the reviewer paid.

Rules:

- Every figure must come from a page or search result you actually saw in this session. Never
  estimate from the kind of place it is, and never use your own memory as a source of prices.
- Prefer 2024–2026 evidence. Older figures may be used only as weak evidence, and you must give
  their year. Prices in Portugal have risen a lot since 2021.
- Try for two independent indications per house. If you find only one, say so.
- Make sure the page is about the right house: same name and same town or street. Many houses
  share names ("O Manel", "Casa Lindo"). If you are not sure, treat it as not found.
- Aggregator price tiers shown only as "$", "$$", "cheap", "moderate" are weak evidence on
  their own; record them but look for a figure in euros.
- Do not spend more than about six searches or page fetches on one house. If nothing usable
  turns up, give the verdict `unknown`. An honest `unknown` is worth more than a guess.
- If you happen to see clear signs that a house has closed for good or changed name or owner,
  record it in `closedSigns`. Do not go looking for this.
- Be polite to websites: no parallel bulk fetching of the same site.

## Opening pages

Search-result summaries are rarely enough: the figures are on the pages. Open them. Use
whatever you have, in this order: a web-fetch tool; the `web-fetch` agent type if your session
offers one (using it to read a page is ordinary tool use and is allowed, despite the "no
subagents" rule below); or `curl -sL -A "Mozilla/5.0" <url>` from the shell, piped through a
text extractor. Pages that usually carry prices: the house's Restaurant Guru page
(`restaurantguru.com/<slug>`, "Price range per person" and the Google reviewers' "Price per
person"), its Wanderlog page (often already in the input `sources`), cardapio.menu,
menu-photo pages, Zomato and TheFork. Try at least three different routes for a house before
giving the verdict `unknown`.

## Verdicts

- `ok-1`: the evidence supports band 1 (up to about 12 €).
- `ok-2`: the evidence supports band 2 (about 12–25 €).
- `borderline`: a normal meal lands around 23–30 €, or the sources disagree across the 25 € line.
- `above`: a normal meal clearly costs more than 25 € per person.
- `unknown`: no usable price evidence found.

`suggestedBand` is 1 or 2 for the `ok-*` verdicts (it may differ from the band the guide has
now, which is in the input as `price`), and `null` otherwise.

## Output file

Write a JSON array to the output path named in your task, one object per house in your input,
in the same order, none skipped:

```json
{
  "id": "casa-exemplo-porto",
  "currentBand": 2,
  "verdict": "ok-2",
  "suggestedBand": 2,
  "typicalLow": 14,
  "typicalHigh": 20,
  "confidence": "high",
  "evidence": [
    {
      "url": "https://…",
      "year": 2026,
      "says": "Restaurant Guru: price range per person 10–20 €"
    },
    {
      "url": "https://…",
      "year": 2025,
      "says": "Menu photo: prato do dia 9,50 €, posta 16 €"
    }
  ],
  "closedSigns": "",
  "comment": "Weekday lunch menu 9,50 €; dinner à la carte about 18 €."
}
```

- `typicalLow` / `typicalHigh`: your reading, in euros, of what a normal meal costs per person;
  `null` for `unknown`.
- `confidence`: `high` (two or more independent recent indications that agree), `medium`
  (one good recent indication, or two that roughly agree), `low` (old or weak evidence only).
- `says`: quote or closely paraphrase what the page states, with the figures. Keep it short.
- `comment`: one or two plain sentences in English. Empty string if nothing to add.

Check that the file parses before you finish:
`node -e "JSON.parse(require('fs').readFileSync(process.argv[1],'utf8'))" <file>`

Do not edit any other file. Do not start subagents. Do not commit anything.

## Final report

Start with: model used, why, and tokens or cost if you can see them. Then: how many houses you
checked; the list of `above` and `borderline` houses with one line of evidence each; the houses
whose band you would change between 1 and 2; how many are `unknown`; and anything you are not
sure about. If you have no way to search or open web pages, stop at once and say so instead of
filling the file from memory.
