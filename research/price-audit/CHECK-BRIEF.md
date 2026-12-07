# Price audit — cross-check brief

Read `BRIEF.md` in this folder first: it defines the guide, the price bands, what "a normal
meal" means, the evidence rules and how to open pages. This brief adds the cross-check job.

A first pass judged the houses in your input file to be `above` the guide's limit (a normal
meal clearly over 25 € per person, without wine), or `borderline`, or possibly closed. Houses
judged `above` will be removed from the guide, so each verdict has to be checked by someone
who did not make it. That is you. You research and report; you do not edit the guide.

## How to check

For each house, form your own view from pages you open in this session. The first-pass
evidence is in the input under `firstPass`; treat it as leads, not as facts. Some of it has
already proved wrong or weak:

- **GastroRanking** shows "30–45 €" per person for many houses regardless of what they cost
  (it shows that for a park bar whose reviewers praise a cheap menú del día). Do not count a
  GastroRanking price as evidence.
- **Guia Repsol** "price from" brackets run high (it shows "over 60 €" for a house where
  other sources put a full meal at 30–35 €). Count it as weak evidence at most.
- Aggregator figures quoted in the first pass may have been read from a search summary, not
  from the page. Re-read them yourself where you can.
- One first-pass "closed" claim cited an article that may be about a different business.

What counts most, in order:

1. A current menu with prices: the house's own site (many use `*.eatbu.com`), Facebook or
   Instagram, TheFork, Uber Eats or Glovo, or a dated menu photo. Work out a normal meal from
   it: a main dish as locals order it (a full dose is often shared by two; say so when the
   menu or reviews show that), plus bread or a starter or a dessert, a drink that is not
   bottled wine, and coffee.
2. What Google reviewers report paying per person (the brackets shown on Google, Restaurant
   Guru or cardapio.menu), with dates, 2024–2026 preferred. Several entries are better than one.
3. Recent press with prices.

Restaurant Guru, Tripadvisor and Guia Repsol often refuse automated fetches. Try the
alternative hostnames (`pt.restaurantguru.com`, `es.restaurantguru.com`), wait and retry
once, and otherwise use the extract your search tool returns for that page, saying in `says`
that it came from a search extract.

For a "possibly closed" house, find out what is true: open the cited page, check that it is
about this house at this address, and look for reviews or posts dated after the supposed
closure.

## Verdicts

- `keep-1`: a normal meal is up to about 12 €.
- `keep-2`: a normal meal is about 12–25 €. Use this too when the house has dear dishes but
  most people clearly eat a normal meal for 25 € or less.
- `drop-price`: a normal meal clearly costs more than 25 € per person. Needs two independent
  indications that you saw yourself, at least one from 2024–2026.
- `drop-closed`: solid evidence the house at this address has closed for good.
- `unsure`: the evidence you could reach does not settle it. Say what would.

## Output file

A JSON array at the output path named in your task, one object per input house, input order:

```json
{
  "id": "casa-exemplo-porto",
  "guideBand": 2,
  "verdict": "keep-2",
  "typicalLow": 16,
  "typicalHigh": 24,
  "confidence": "high",
  "open": "open",
  "evidence": [
    { "url": "https://…", "year": 2026, "says": "Own menu: prato do dia 9,50 €, posta 17 €, sobremesas 3 €" }
  ],
  "agreesWithFirstPass": true,
  "comment": "Posta at 17 € plus drink, dessert and coffee is about 24 €."
}
```

`open` is `open`, `closed`, `temporarily-closed` or `not-checked`. `comment` is one to three
plain English sentences giving the reasoning. Save the file as you go. Check that it parses:
`node -e "JSON.parse(require('fs').readFileSync(process.argv[1],'utf8'))" <file>`

Do not edit any other file. Do not commit. Apart from a `web-fetch` agent for reading pages,
do not start subagents.

## Final report

Start with: model used, why, and tokens or cost if visible. Then one line per house: verdict,
typical range, and the one or two facts that decided it. Then: where you disagree with the
first pass and why, and what you could not settle.
