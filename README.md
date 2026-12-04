# Tascas do Norte

A pocket guide to cheap, traditional places to eat from Coimbra northwards, plus a few across
the Galician border: 204 houses in 93 towns.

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

## Layout

| Path                   | What it holds                                                                                                       |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `src/data/places.json` | The guide itself, one house per line. Validated at startup.                                                         |
| `src/data/roads.json`  | Riding roads: text, waypoints and the line of each road.                                                            |
| `src/data/routes.ts`   | The six curated routes (lists of place ids per day).                                                                |
| `src/domain/`          | Pure logic: schemas, filtering, distances, route and corridor maths, GPX, URL and storage formats, form validation. |
| `src/api/`             | The three network clients: reviews (PostgREST), routing (Valhalla), town search (Photon).                           |
| `src/state/`           | App state (signals), routing between screens, saved lists, install prompt.                                          |
| `src/ui/`              | Preact views and the MapLibre map.                                                                                  |
| `db/migrations/`       | SQL migrations, applied by `db/migrate.ts` and tracked in `schema_migrations`.                                      |
| `tests/`               | Vitest unit tests; `tests/integration/` runs the SQL rules against a real PostgreSQL.                               |
| `research/`            | Raw research and the one-off merge script behind the December 2026 additions.                                       |

## Editing the guide

Edit `src/data/places.json` directly. Each entry follows `placeSchema` in
`src/domain/schema.ts`; `pnpm test` fails on a bad entry. Set `checked` to the month you
verified the house, and `approx: true` when the coordinates mark the street rather than the
door. A house that closes is removed from the file; old links then show a "no longer in the
guide" page.

`research/build_data.py` is how the first edition (`tascas-norte.html`) and the research files
were merged into `places.json`. It is kept for provenance; re-running it overwrites manual edits.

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
