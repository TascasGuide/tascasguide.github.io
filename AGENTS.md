# AGENTS.md — Instructions for AI Coding Agents

This file tells AI coding agents (Claude Code, Codex, Cursor, OpenCode, Antigravity, Copilot, etc.)
how to contribute safely and accurately to **Tascas Guide** (`TascasGuide/tascasguide.github.io`).

Read this before editing any file.

## 1. What this project is

**Tascas Guide** is a free, static, offline-capable pocket guide (PWA) to cheap, traditional,
non-touristy places to eat in northern Portugal (from Coimbra/Pombal northwards) plus a few just
across the Galician border.

- **Site**: `https://tascasguide.github.io/`
- **GitHub org**: `https://github.com/TascasGuide`
- **Language of user-facing copy and data**: **European Portuguese (`pt-PT`)** — plain, concrete,
  short sentences, zero marketing hype. Never use Brazilian Portuguese (`pt-BR`) phrasing or
  promotional fluff.
- **Language of code, comments, tests, commit messages, and PRs**: English (or Portuguese for
  data/issue context where natural).

## 2. Architecture & hard constraints

Keep the stack lightweight, static, and free to host:

- **Static single-file PWA**: Vite 8 + `vite-plugin-singlefile` + `vite-plugin-pwa`, deployed to
  GitHub Pages via `.github/workflows/deploy.yml`.
- **No application server**: Community reviews and suggestions go directly from the browser to
  Supabase PostgREST. Access control, validation, and rate limits live in PostgreSQL SQL
  (`db/migrations/`), not in an app server.
- **UI & state**: Preact 11 + `@preact/signals`, MapLibre GL JS (OpenFreeMap tiles), Zod v4.
- **Strict TypeScript**: `strict: true`, `noUncheckedIndexedAccess: true`,
  `exactOptionalPropertyTypes: true`, `verbatimModuleSyntax: true`, `allowImportingTsExtensions: true`.
  - Always include explicit `.ts` / `.tsx` extensions on relative imports.
  - Always use `import type` for type-only imports (`@typescript-eslint/consistent-type-imports`).
  - No `any` without a written justification.
- **Version pins (do not upgrade without checking)**:
  - `maplibre-gl` stays on **v5** (v6 loads a separate worker file, breaking the single-file build).
  - `typescript` stays on **v6** until `typescript-eslint` supports v7.
- **Never commit secrets**: `.env.production` holds only the intentionally public `VITE_COMMUNITY_URL`,
  `VITE_COMMUNITY_KEY` (publishable key), and `VITE_SITE_URL`. Never commit a database password,
  `DATABASE_URL`, or `sb_secret_` / `service_role` key.
- **Do not run `research/build_data.py`**: It is kept for historical provenance and overwrites
  manual edits to `src/data/places.json`.

## 3. Repository layout

| Path                   | Purpose                                                                                                                                           |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/data/places.json` | Canonical list of houses (**one JSON object per line**; ignored by Prettier).                                                                     |
| `src/data/roads.json`  | Riding roads for the Moto tab (ignored by Prettier).                                                                                              |
| `src/data/routes.ts`   | Curated multi-stop routes referencing place IDs from `places.json`.                                                                               |
| `src/domain/`          | Pure TypeScript logic: Zod schemas (`schema.ts`, `moto.ts`), filtering, rest days (`hours.ts`), routing, GPX, URLs, share-page text, form checks. |
| `src/api/`             | Network clients: PostgREST (`community.ts`), Valhalla (`routing.ts`), Photon (`geocode.ts`).                                                      |
| `src/state/`           | Preact signals store, routing, localStorage persistence, PWA install state.                                                                       |
| `src/ui/`              | Preact components and MapLibre map.                                                                                                               |
| `src/styles/app.css`   | All styling (light theme default, WCAG AA contrast, 44px touch targets on mobile).                                                                |
| `scripts/`             | Build-time static share pages (`share-pages.ts`) and OG image template (`og-image.html`).                                                         |
| `db/migrations/`       | Numbered PostgreSQL migrations (`db/migrate.ts` tracks them in `schema_migrations`).                                                              |
| `supabase-setup.sql`   | Generated copy of all migrations (`pnpm db:print > supabase-setup.sql`).                                                                          |
| `tests/`               | Vitest unit tests, PostgreSQL integration tests (`tests/integration/`), Playwright E2E (`tests/e2e/`).                                            |
| `research/`            | Historical research and audit datasets/briefs (reference only; do not edit unless running a dedicated audit).                                     |

## 4. Task playbooks

### A. Adding, updating, or removing a house (`src/data/places.json`)

**Editorial fit**:

- Must be a real, currently open traditional tasca, adega, taberna, casa de pasto, bifana/sandes
  counter, cachorrinho/francesinha snack-bar, or traditional grill/seafood house.
- Geography: northern Portugal (roughly Coimbra/Pombal northwards: `lat` 39.5–42.6, `lon` -9.3 to
  -6.0) or just across the border in Galiza (`region: "Galiza"`, `country: "Espanha"`).
- Price: **only two tiers** — `1` (`até 12 €` per person without wine) or `2` (`12 a 25 €`).
  No fine dining, chains, hotel restaurants, or tourist traps.

**Hard accuracy rules (zero hallucination)**:

1. **Never invent or guess facts from memory.** Every house, open status, address, phone,
   coordinate, price range, closing day, payment flag, and dish must come from sources you actually
   opened/verified in your session (or explicit first-hand facts provided by the human contributor).
   If you lack web access to verify a field, omit the optional field and state clearly what still
   needs human verification.
2. **Check for duplicates first.** Search `src/data/places.json` by name, town, and nearby
   coordinates so the same house is never added twice under a variant name.
3. **Verify coordinates.** Geocode via OpenStreetMap Nominatim (polite rate limit: max 1 req/sec,
   never parallel) or verify on OpenStreetMap/Google Maps. Use 5 decimal places. Set `"approx": true`
   only when coordinates point to the street rather than the exact door.
4. **Verify Google rating properly.** Include `rating` (1 decimal) and `reviews` (integer) **only
   together** and **only** from Google (or a source explicitly labeled as Google's rating). Never
   put TripAdvisor, TheFork, or Zomato scores in `rating`. If unavailable, omit both.
5. **Be conservative with boolean flags.** All boolean flags (`approx`, `special`, `cashOnly`,
   `lunchOnly`, `bookAhead`) are `z.literal(true).optional()` — **omit them when false or unknown;
   never write `false`**.
   - `cashOnly: true`: only when confirmed by recent evidence (2023–2026) with no newer evidence of
     card/Multibanco acceptance. Never assume a tasca is cash-only.
   - `lunchOnly: true`: only when verified hours confirm no dinner service on any open day.
6. **Follow every schema invariant** (`src/domain/schema.ts` & `tests/data.test.ts`):
   - `id`: unique kebab-case ASCII slug, conventionally `<name-slug>-<town-slug>` (e.g.
     `"bem-haja-nelas"`). Regex: `/^[a-z0-9]+(-[a-z0-9]+)*$/`.
   - `region`: one of `Aveiro`, `Braga`, `Bragança`, `Castelo Branco`, `Coimbra`, `Galiza`,
     `Guarda`, `Leiria`, `Porto`, `Viana do Castelo`, `Vila Real`, `Viseu`.
   - `country`: set `"Espanha"` **if and only if** `region === "Galiza"`; omit for Portugal.
   - `type`: `"tasca" | "sandes" | "cachorro" | "peixe" | "carne" | "regional"`.
   - `price` & `priceRange`: `price: 1` requires `priceRange[0] <= 12 && priceRange[1] <= 16`;
     `price: 2` requires `priceRange[1] > 12`. Both values must be positive integers (`low <= high`).
   - `address`: **required for every house** (`tests/data.test.ts` enforces 100% coverage) — full
     street address with door number (when available), postal code, and town.
   - `phone`: spaced international format matching country — `"+351 XXX XXX XXX"` (Portugal) or
     `"+34 XXX XXX XXX"` (Galiza). Omit if unverified.
   - `dishes`: 1–5 concrete signature dishes in European Portuguese.
   - `note`: concise European Portuguese (~80–200 chars), factual, no hype. Avoid quoting prices
     that contradict `priceRange`.
   - `closedDays`: short Portuguese phrase (`"Domingo"`, `"Segunda e terça"`, or `"Todos os dias"`
     when verified open 7 days). Never put researcher notes like `"confirmar"`, and if `"todos os
dias"` appears, the string must start with `"Todos os dias"`. The "Abertas hoje" filter reads
     this phrase (`closedWeekdays` in `src/domain/hours.ts`), so stick to weekday names joined by
     `e` or a range with `a` (`"Segunda a quarta"`); put partial closures in an aside starting
     with `e` (`"Segunda (e domingo ao jantar)"`). `tests/data.test.ts` fails on a phrase the
     parser cannot read.
   - `checked`: `"YYYY-MM"` month of verification.
   - `sources`: array of valid `https://` URLs backing the entry (strongly recommended for every
     addition or update).
7. **Preserve formatting**: `src/data/places.json` is formatted with **exactly one house object per
   line** (2-space indent). Do not pretty-print the file across multiple lines.
8. **Removing a permanently closed house**: delete its line from `src/data/places.json` AND check
   `src/data/routes.ts` (and `tests/data.test.ts`) to make sure no curated route still references
   the removed `id`. Old share links automatically show the "no longer in the guide" screen.

### B. Editing curated routes or moto roads

- **Curated routes** (`src/data/routes.ts`): Every stop ID must exist in `src/data/places.json`, and
  every route day must have at least 2 stops. Note that `tests/e2e/routes.spec.ts` asserts the
  number of curated routes (`ROUTES`), so update that test if adding or removing a route.
- **Moto roads** (`src/data/roads.json`): Must satisfy `roadListSchema` in `src/domain/moto.ts`
  (unique kebab-case `id`, `path` as `[lon, lat]` tuples with at least 20 points, `waypoints` with
  at least 2 points, `sources` with at least 1 URL, `summary` ≤ 260 chars). Keep one road object
  per line. Note that `tests/e2e/moto.spec.ts` asserts `ROADS` length, so update it if adding or
  removing a road.

### C. Code, UI, and UX changes

- Keep pure logic in `src/domain/` (with unit tests in `tests/`), network calls in `src/api/`,
  state in `src/state/`, and views in `src/ui/`.
- Keep all user-visible strings in natural **European Portuguese (`pt-PT`)**.
- Respect accessibility and responsive layout:
  - Minimum **44px touch targets** on mobile / coarse pointers.
  - Must work cleanly from **360px** (narrow phone) to **1920px** (desktop) with no horizontal
    overflow (`tests/e2e/layout.spec.ts` checks 360, 390, 768, 1024, 1366, and 1920px).
  - Preserve keyboard focus and WCAG AA contrast (light theme is the default).
- If you add or change shareable routes/metadata, update `src/domain/share.ts` and
  `scripts/share-pages.ts` plus `tests/share.test.ts`.
- Run Prettier (`pnpm format`) on modified TypeScript/CSS files (it automatically ignores
  `places.json` and `roads.json`).

### D. Database & community schema changes

- Never edit an already-applied migration in `db/migrations/` (such as `0001_community.sql`). Add a
  new numbered SQL file (e.g., `0002_...sql`).
- Keep `anon` locked down to strict column-level grants, RLS policies, and rate-limit triggers.
- Regenerate `supabase-setup.sql` with `pnpm db:print > supabase-setup.sql`.
- Test against real PostgreSQL with `pnpm test:db` (see Section 5).

## 5. Required verification before opening a PR

Run these checks locally and report the exact commands and results in your PR description:

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

When changing SQL migrations or `db/`:

```sh
docker compose up -d db
DATABASE_URL=postgres://app:app@localhost:5433/app pnpm test:db
```

When changing UI, routing, PWA, map, or community flows (recommended before merge):

```sh
docker compose up --build -d
pnpm test:e2e --project=chromium-390 --project=chromium-1366
```

(Remember to rebuild the `web` container after editing `src/`: Playwright tests run against the
built site served on `:8080`, not the Vite dev server.)

## 6. Pull request etiquette for agents

- Keep PRs focused on a single purpose (e.g., one batch of verified houses, one bug fix, or one
  feature).
- In the PR description:
  - List every source URL used to verify new or updated houses (or state if verified in person).
  - Clearly flag any field you could not verify rather than guessing.
  - Note which AI tool/model assisted and confirm a human reviewed the facts and diff.
  - Report the exact verification commands you ran.
