## Summary

<!-- Briefly describe what this PR changes and why. -->

## Type of contribution

- [ ] New house(s) in `src/data/places.json`
- [ ] Data update or permanent closure removal
- [ ] Curated route (`src/data/routes.ts`) or moto road (`src/data/roads.json`)
- [ ] Code, UI, accessibility, or bug fix
- [ ] Database migration (`db/migrations/` + `supabase-setup.sql`)
- [ ] Documentation

## Data verification (required for place/route/road changes)

- **Sources / evidence**: <!-- List URLs checked or note if verified in person -->
- **Unverified / omitted fields**: <!-- Note anything left out rather than guessed -->

## AI assistance

- [ ] No AI coding agent was used
- [ ] Assisted by an AI coding agent (model/tool: `...`) following `AGENTS.md`, and a human verified every fact and diff

## Checks run

- [ ] `pnpm lint`
- [ ] `pnpm typecheck`
- [ ] `pnpm test`
- [ ] `pnpm build`
- [ ] `pnpm test:db` (if touching `db/migrations/`)
- [ ] `pnpm test:e2e` (if touching UI, map, routing, PWA, or community flows)
