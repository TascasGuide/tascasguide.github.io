# Tascas Guide

A pocket guide to cheap, traditional places to eat from Coimbra northwards, plus a few across
the Galician border: 226 houses in 100 towns.

- **Explore**: search, filters, a map, "near me", saved and visited lists.
- **Routes**: six ready-made routes and a builder for your own, with Google Maps and GPX export.
- **Moto**: "Almoço a caminho" plans a group ride from A to B (motorcycle routing, motorways
  optional) and lists the houses along it in riding order with arrival times; nine classic
  riding roads with the houses near each; a ready-to-send WhatsApp message for the group.
- **Community**: visitors can review a house and suggest a new one. Everything is moderated.
- **Installable**: it installs on a phone as an app (PWA) and keeps working with no signal.

The page is static: `pnpm build` writes a self-contained `dist/index.html` plus the few files a
browser needs to install it (manifest, icons, service worker).

## Run it

Requires Node 24+ and pnpm 10 (`npx -y pnpm@10 <script>` works if pnpm is not installed).

```sh
pnpm install
pnpm dev        # the page only, http://localhost:5173
pnpm build      # dist/
```

To run everything the page talks to (PostgreSQL 18, migrations, the reviews API, the built site):

```sh
docker compose up --build   # site on http://localhost:8080, API on :3001, database on :5433
```

`pnpm dev` picks up the local API from `.env.development`.

Quality gates, all run by CI:

```sh
pnpm lint && pnpm typecheck && pnpm test && pnpm build
DATABASE_URL=postgres://app:app@localhost:5433/app pnpm test:db   # needs `docker compose up db`
```

**Browser tests.** `tests/e2e` drives the built guide with Playwright in Chrome, Firefox and
Safari's engine at six window sizes (360, 390, 768, 1024, 1366 and 1920 px wide). Every test
runs at 390 and 1366; the other sizes run the layout checks. They need the local stack and
never touch the production reviews database; the public map, routing and town-search servers
are replaced by stand-ins.

```sh
docker compose up --build -d                 # page on :8080, reviews API on :3001, database on :5433
pnpm exec playwright install chromium firefox
pnpm test:e2e                                # Chrome and Firefox
pnpm test:e2e --project=chromium-390         # one browser at one size
pnpm test:e2e:webkit                         # Safari's engine, inside Playwright's Docker image
```

Rebuild the `web` container after changing `src/`: the tests run against the built page, not
the dev server.

## Hosting, for free

**The page — GitHub Pages.** `.github/workflows/deploy.yml` builds and publishes `dist/` on every
push to `main`. One-time setup: push to a public GitHub repository, then Settings → Pages →
Source: "GitHub Actions". Any other static host works too (build `pnpm build`, publish `dist`);
it must serve over HTTPS for the app install and offline mode to work.

**Reviews and suggestions — Supabase free plan.** The page reads and writes two Postgres tables
through Supabase's REST API. Without it the guide still works; the forms are simply left out.

1. Create a project at supabase.com (free plan).
2. Apply the schema, one of two ways:
   - `DATABASE_URL='<connection string>' pnpm db:migrate`. Use the "Session pooler" string from
     the project's Connect dialog; the "Direct connection" host is IPv6-only.
   - or `pnpm db:print > supabase-setup.sql` and paste that file into the Supabase SQL editor.
     It applies the same migrations and records them, so the runner stays in step.
3. Put the API address and key in `.env.production`: `VITE_COMMUNITY_URL` =
   `https://<project-ref>.supabase.co/rest/v1` and `VITE_COMMUNITY_KEY` = the project's
   publishable key. Both are public by design and are committed; the database rules are what
   protect the data. The database password and the secret key never go in the repository.
4. Deploy.

Free projects are paused after a week without activity; `.github/workflows/keepalive.yml` reads
one row twice a week to prevent that. Delete `.env.production` to publish without reviews.

**Inbox.** `.github/workflows/community-inbox.yml` runs `scripts/community-inbox.ts` once a day:
every suggestion with status `new` and every review with status `pending` becomes one GitHub
issue (labels `new-place`, `data-fix`, `community`), never twice, and never with the visitor's
contact. It needs the repository secret `SUPABASE_SECRET_KEY` (a Supabase secret key) and the
grants in `db/migrations/0002_service_role_grants.sql`; without the secret it does nothing.

**Moderating.** Nothing a visitor sends is public until you approve it. In the Supabase table
editor, set `status` to `approved` (or `rejected`) on rows of `reviews`; suggestions arrive in
`suggestions` with status `new`. Or in SQL:

```sql
select id, place_id, author, rating, body from reviews where status = 'pending' order by id;
update reviews set status = 'approved' where id in (…);
```

**Other services the page calls**, all free and keyless: OpenFreeMap (map tiles), Valhalla on
openstreetmap.de (motorcycle routing) and Photon (town search). The last two are public servers
with no guarantees; when routing does not answer, the planner falls back to a straight line and
says so.

## Link previews

Pasting a link into WhatsApp, Telegram, X, Slack or iMessage shows a card with an image, a title
and a text. The crawlers behind those cards do not run JavaScript and never see the URL hash, so
the build gives them something to read, all static and free:

- `public/og.png` — the card image, 1200×630, drawn as the cover of the printed guide. Its source
  is `scripts/og-image.html`; regenerate with `npx -y pnpm@10 og:image` (renders it with the system
  Chromium, no network needed: the fonts come from node_modules).
- One tiny page per shareable screen — `casa/<id>/`, `rotas/<id>/`, `rotas/`, `moto/` and
  `moto/<road-id>/` — emitted at build time by the plugin in `scripts/share-pages.ts`. Each carries
  its own title, description and address and redirects straight into the app with a relative path,
  so the same files work at the site root, under a sub-folder and on localhost. The service worker
  does not precache them; they are door mats for crawlers, not for visitors.
- The preview tags of the main page that need an absolute address (`og:url`, `og:image`,
  `twitter:image`, canonical) are filled in at build time from `VITE_SITE_URL` in
  `.env.production`. Builds without it (local, Docker) simply leave those tags out rather than
  emit broken values.

Honest limits: a shared ride plan (`moto/?de=…&para=…`) lands on the right plan in the app, but its
card is the generic planner card — the plan travels in the query and the image and text cannot
change per link without a server. Personal routes and the saved list have no card of their own and
show the guide's. And the apps cache previews for days: after a change, old cards keep circulating
until each app re-fetches (WhatsApp is the slowest).

## Layout

| Path                   | What it holds                                                                                                       |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `src/data/places.json` | The guide itself, one house per line. Validated at startup.                                                         |
| `src/data/roads.json`  | Riding roads: text, waypoints and the line of each road.                                                            |
| `src/data/routes.ts`   | The six curated routes (lists of place ids per day).                                                                |
| `scripts/`             | The preview-card source (`og-image.html`) and the build plugin that writes the tiny share pages.                    |
| `src/domain/`          | Pure logic: schemas, filtering, distances, route and corridor maths, GPX, URL and storage formats, form validation. |
| `src/api/`             | The three network clients: reviews (PostgREST), routing (Valhalla), town search (Photon).                           |
| `src/state/`           | App state (signals), routing between screens, saved lists, install prompt.                                          |
| `src/ui/`              | Preact views and the MapLibre map.                                                                                  |
| `db/migrations/`       | SQL migrations, applied by `db/migrate.ts` and tracked in `schema_migrations`.                                      |
| `tests/`               | Vitest unit tests; `tests/integration/` runs the SQL rules against a real PostgreSQL.                               |
| `research/`            | Raw research and the merge scripts behind the December 2026 additions; `price-audit/` is the price check.           |

## Editing the guide

Edit `src/data/places.json` directly. Each entry follows `placeSchema` in
`src/domain/schema.ts`; `pnpm test` fails on a bad entry. Set `checked` to the month you
verified the house, and `approx: true` when the coordinates mark the street rather than the
door. A house that closes is removed from the file; old links then show a "no longer in the
guide" page.

`research/build_data.py` is how the first edition (`tascas-norte.html`) and the research files
were merged into `places.json`. It is kept for provenance; re-running it overwrites manual edits.

## Contributing

Contributions are welcome — new verified houses, corrections, curated routes, moto roads, bug
fixes, and UX improvements across the [TascasGuide organization](https://github.com/TascasGuide).

- **Humans**: read [`CONTRIBUTING.md`](./CONTRIBUTING.md) for editorial criteria, data rules, and
  how to open an issue or pull request.
- **AI coding agents**: read [`AGENTS.md`](./AGENTS.md) (also loaded by [`CLAUDE.md`](./CLAUDE.md))
  for the full schema, zero-hallucination verification rules, formatting constraints, and required
  local checks before opening a PR.

## Why this is not the usual service stack

The house standard is a Fastify service with PostgreSQL in Docker. This project keeps the parts
that fit and drops the server, on purpose:

- **No Fastify service.** The requirement is free hosting, and a server that stays up costs
  money or sleeps. The page is static, and the only server-side state (reviews, suggestions) is
  reached through PostgREST, which Supabase hosts for free. The API's access rules are written
  once, in SQL (column grants, row-level security, an hourly cap), instead of in a service that
  would have to be deployed and kept running.
- **PostgreSQL, migrations and Docker are as standard**: schema in `db/migrations`, a migration
  runner with `schema_migrations`, a multi-stage non-root Dockerfile, and a compose stack with a
  healthchecked PostgreSQL 18. Supabase may run an older major version than 18; the migration
  uses nothing version-specific.
- Saved places and the personal route stay in the visitor's browser (`localStorage`); shared
  routes and ride plans travel in the link.

## Version pins

- `maplibre-gl` stays on v5. v6 loads its worker from a separate file, which breaks the
  single-file build.
- `typescript` stays on v6 until `typescript-eslint` supports v7.
