# Contributing to Tascas Guide

Thank you for helping build **Tascas Guide** (`https://github.com/TascasGuide`). This guide
covers every way to contribute — whether you want to suggest a neighborhood tasca in 30 seconds,
open a data pull request, fix a bug, or use an AI coding agent to help you contribute.

## Quick ways to contribute (no code needed)

- **Suggest a new tasca**: Use the [Sugerir form on the live guide](https://tascasguide.github.io/#/sugerir)
  or open a [Suggest a house issue](https://github.com/TascasGuide/tascasguide.github.io/issues/new?template=suggest-place.yml).
- **Report a closure or wrong detail**: Click **"Assinalar erro ou fecho"** on any house's page in
  the guide, or open a [Report a fix issue](https://github.com/TascasGuide/tascasguide.github.io/issues/new?template=report-fix.yml).
- **Report a bug or suggest a feature**: Open a [Bug or feature issue](https://github.com/TascasGuide/tascasguide.github.io/issues/new?template=bug-or-feature.yml).

## What belongs in the guide

We keep the bar tight so visitors can trust every pin on the map:

- **Region**: Northern Portugal (roughly Coimbra/Pombal northwards) plus a few spots just across
  the Galician border.
- **Style**: Real tascas, adegas, tabernas, casas de pasto, bifana/sandes counters,
  cachorrinho/francesinha snack-bars, and honest traditional grill/seafood houses with local
  clientele.
- **Price**: Affordable — tier `1` (`até 12 €` per person without wine) or tier `2` (`12 a 25 €`).
  No fine dining, chains, hotel restaurants, or tourist traps.
- **Verified & open**: Every addition or edit must be backed by recent online evidence (2025–2026)
  or a recent first-hand visit.

## Contributing data via Pull Request (`src/data/places.json`)

1. **Fork and clone** the repository, then install dependencies (Node 24+ and pnpm 10):
   ```sh
   pnpm install
   ```
2. **Check for duplicates** in `src/data/places.json` first.
3. **Add or edit a house** in `src/data/places.json` — keep **one JSON object per line** (2-space
   indent) so diffs stay clean. Example:
   ```json
   {
     "id": "tasca-exemplo-braga",
     "name": "Tasca Exemplo",
     "city": "Braga",
     "region": "Braga",
     "type": "tasca",
     "price": 1,
     "priceRange": [8, 12],
     "lat": 41.55032,
     "lon": -8.42651,
     "address": "Rua Exemplo 12, 4700-000 Braga",
     "phone": "+351 253 000 000",
     "dishes": ["Rojões", "papas de sarrabulho"],
     "note": "Balcão de bairro, prato do dia honesto e clientela da terra.",
     "closedDays": "Domingo",
     "checked": "2026-12",
     "sources": ["https://..."]
   }
   ```
   Key field rules (full schema in `src/domain/schema.ts`):
   - `id`: unique lowercase kebab-case (`<slug>-<town>`).
   - `country`: `"Espanha"` only when `region` is `"Galiza"`; omit for Portugal.
   - `price` & `priceRange`: `1` (`low <= 12`, `high <= 16`) or `2` (`high > 12`).
   - `phone`: `"+351 XXX XXX XXX"` or `"+34 XXX XXX XXX"` (omit if unknown).
   - `rating` & `reviews`: Google ratings only, always provided together (or both omitted).
   - Boolean flags (`approx`, `special`, `cashOnly`, `lunchOnly`, `bookAhead`): only include when
     verified `true`; omit otherwise (never write `false`).
   - `note`: short, concrete **European Portuguese (`pt-PT`)** without hype.
   - `closedDays`: short Portuguese phrase (`"Domingo"`, `"Segunda e terça"`, or `"Todos os dias"`).
   - If removing a permanently closed house, also check `src/data/routes.ts` so no curated route
     references its `id`.
4. **Run the checks** before opening your PR:
   ```sh
   pnpm lint && pnpm typecheck && pnpm test && pnpm build
   ```

## Contributing with AI coding agents

AI coding agents (Claude Code, Codex, Cursor, OpenCode, Antigravity, Copilot, etc.) are very
welcome here! This repository includes [`AGENTS.md`](./AGENTS.md) and [`CLAUDE.md`](./CLAUDE.md)
with the full schema, editorial bar, formatting rules, and required test commands so your agent
knows exactly what to do.

**Example prompts you can give your agent**:

- _"Read AGENTS.md. Research and verify [Tasca Name] in [Town], add it to `src/data/places.json` if it meets the criteria, and run all required checks."_
- _"Read AGENTS.md. Verify whether [Tasca Name] is still open and check its address, phone, closing days, and card/cash policy, then update `src/data/places.json`."_
- _"Read AGENTS.md. Fix issue #123 and run `pnpm lint && pnpm typecheck && pnpm test && pnpm build`."_

**Ground rules for AI-assisted PRs**:

- **You are responsible for what you submit.** Double-check every place name, coordinate, price,
  phone number, and source URL your agent produces — LLMs frequently hallucinate addresses,
  coordinates, and closed restaurants if they don't verify live sources.
- **Cite sources in the PR** (or mention that you visited in person).
- **Keep PRs focused and small** so maintainers can review them quickly.
- **Disclose AI assistance** in the PR template checklist.

## Contributing code, routes, or database changes

- **Code / UI**: Follow the architecture and strict TypeScript conventions in [`AGENTS.md`](./AGENTS.md).
  Run `pnpm lint && pnpm typecheck && pnpm test && pnpm build`, and for UI/map/PWA changes also
  run Playwright E2E tests (`docker compose up --build -d && pnpm test:e2e --project=chromium-390 --project=chromium-1366`).
- **Curated routes & moto roads**: Edit `src/data/routes.ts` or `src/data/roads.json` and follow
  Section 4B of [`AGENTS.md`](./AGENTS.md).
- **Database / Supabase rules**: Add a new numbered migration in `db/migrations/`, run
  `pnpm db:print > supabase-setup.sql`, and verify with `pnpm test:db` against Docker PostgreSQL.

## Pull Request checklist

Before opening a PR, verify:

- [ ] Changes match the guide's scope and European Portuguese (`pt-PT`) voice.
- [ ] Every added or updated place is verified against real sources or a recent personal visit.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build` all pass locally.
- [ ] No secrets or private credentials are included.
