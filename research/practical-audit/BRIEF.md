# Practical info & payment audit brief — "Tascas do Norte"

"Tascas do Norte" is a Portuguese guide to traditional, affordable places to eat from Coimbra northwards, plus a few in Galicia. Your job is to research practical visitor details for every house in your input JSON file using real web evidence (Google / Google-sourced aggregators like Restaurant Guru, Wanderlog, GastroRanking, plus **TheFork** and **TripAdvisor**).

You ONLY research and write your assigned output JSON file. Do NOT edit `src/data/places.json` or any app code. Do NOT spawn subagents. Do NOT commit anything.

## What to verify for EVERY house

1. **`address`** (string or `null`):
   - Full street address with street name, door number (when available), postal code, and town — e.g. `"Rua de Santo Ildefonso 42, 4000-466 Porto"`.
   - If the input already has an `address`, verify it is accurate (keep or improve it if postal code/door number was missing).
   - If you cannot confirm a real street address for the right house (same name + same town), return `null`. Never guess.

2. **`phone`** (string or `null`):
   - Real landline or mobile phone number for tap-to-call (`tel:`).
   - Format cleanly with country code and standard spacing:
     - Portugal: `"+351 222 001 234"` or `"+351 912 345 678"`
     - Spain (Galiza): `"+34 986 123 456"`
   - Must match the exact house (name + town). Return `null` if not confirmed.

3. **`lunchOnly`** (boolean or `null`) and **`closedDays`** (string or `null`):
   - `lunchOnly`:
     - `true` ONLY if verified opening hours show it serves lunch only (e.g. closes by ~15:00–16:30 on all open days, no dinner service).
     - `false` if verified to also serve dinner (e.g. open past 19:00 on at least some days).
     - `null` if opening hours could not be confirmed.
   - `closedDays`:
     - Short Portuguese phrase for regular weekly closing day(s) when verified, e.g. `"Domingo"`, `"Segunda"`, `"Domingo e segunda"`, `"Terça"`, `"Sábado e domingo"`, or `"Todos os dias"` (meaning open 7 days a week — we record this explicitly so we know hours were checked!).
     - `null` if opening hours could not be confirmed.

4. **`payment`** (`"card"` | `"cash-only"` | `"unknown"`) — **CRITICAL PRIORITY**:
   - The project owner specifically suspects that most places accept cards (Multibanco / debit / credit / contactless / MB Way) and wants every house — **especially any house currently marked `currentCashOnly: true`** — cross-checked across **Google (and Google-sourced listings like Restaurant Guru / Wanderlog / GastroRanking), TheFork, and TripAdvisor** (plus recent 2023–2026 reviewer comments).
   - `"card"`: verified accepts cards / Multibanco / credit or debit card / contactless / MB Way (e.g. Google "Payments: Credit cards / Debit cards / NFC" shown on Restaurant Guru/Wanderlog, TheFork payment methods, TripAdvisor "Accepts Credit Cards", or recent reviews mentioning Multibanco/card).
   - `"cash-only"`: verified ONLY accepts cash ("Só dinheiro", "Cash only", "Não aceita Multibanco/cartão") in 2023–2026 sources/reviews, with NO newer evidence that they started taking cards.
   - `"unknown"`: no reliable payment evidence found. (Never guess `"cash-only"` just because a place is a traditional tasca!)

5. **`priceRange`** (optional bonus ONLY when input `priceRange` is `null`):
   - If the input has `"priceRange": null`, record `[low, high]` in euros if you see reliable 2024–2026 per-person pricing; otherwise `null`.

## Research rules

- Every fact MUST come from a web page or search result seen in this session. Never use memory or guess.
- Verify identity carefully (same name AND same town/parish/street). Many Portuguese tascas share common names ("O Manel", "A Tasquinha"). If unsure, return `null` / `"unknown"`.
- Start with the existing `sources` URLs in your input file when present, then search Google / TripAdvisor / TheFork / Restaurant Guru / Wanderlog / GastroRanking / official Facebook/website.
- Be polite to websites: no aggressive parallel hammering of one domain; keep requests reasonable (max ~3–5 searches/fetches per house).
- If you have no web search or network access in your session, stop immediately and report that instead of guessing.

## Output format

Write a valid JSON array to the output path given in your task, one object per house in the exact same order, none skipped:

```json
[
  {
    "id": "casa-exemplo-porto",
    "address": "Rua Exemplo 42, 4000-001 Porto",
    "phone": "+351 222 001 234",
    "lunchOnly": false,
    "closedDays": "Domingo",
    "payment": "card",
    "paymentConfidence": "high",
    "paymentNotes": "Google/Restaurant Guru lists credit & debit cards; TripAdvisor lists Accepts Credit Cards.",
    "priceRange": null,
    "evidence": [
      {
        "url": "https://...",
        "source": "restaurantguru",
        "says": "Address, phone +351 222 001 234, closed Sun, accepts credit/debit cards."
      }
    ],
    "closedSigns": ""
  }
]
```

- `paymentConfidence`: `"high"` (2+ sources or explicit Google/TheFork/TripAdvisor attribute), `"medium"` (1 source or reviewer mention), `"low"` (old/unclear), or `"none"` (when `payment` is `"unknown"`).
- `closedSigns`: empty string `""` unless you spot clear evidence the place permanently closed.
- Validate JSON syntax before finishing: `node -e "const d = JSON.parse(require('fs').readFileSync(process.argv[1],'utf8')); console.log('valid', d.length)" <output-file>`.
