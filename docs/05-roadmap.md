# Roadmap

> Each phase ends with something deployable and demo-able. Track work as GitHub Issues grouped into
> Milestones that match these phases. Update this file when plans change.

## Phase 0 — Foundations

Goal: an empty but professional repo where everything runs locally and CI is green.

- [x] Confirm name; create the GitHub repo (public) with a README, LICENSE (MIT suggested) and
      `docs/` (these files)
- [x] Short `CLAUDE.md` with working rules and links to these docs
- [x] Add the real commands (install, dev, test, lint) to `CLAUDE.md` once they exist
- [x] Monorepo: pnpm workspaces, Turborepo, base tsconfig, ESLint, Prettier, EditorConfig
- [x] `packages/shared` with Zod and Vitest, plus the first rules-engine function and its tests
- [x] `apps/api`: Fastify hello world, `/health`, env config validated with Zod, pino logging
- [ ] `docker-compose.yml` with Postgres; Prisma 7 schema and first migration (you run them): only
      `GameSystem`, `DataVersion` and `Catalogue`. Done last, with `/health/ready`, once Docker is
      available on the development machine
- [ ] `apps/web`: Next.js + Tailwind + shadcn/ui shell with a home page that calls `/health`
- [x] API error foundations (see 07): shared `AppError` and error shape, Fastify global error handler,
      request IDs, clean shutdown
- [ ] Web error foundations (see 07): API client wrapper, Next.js error boundaries
- [ ] Sentry on web and API, with a test error confirming that events arrive
- [x] GitHub Actions: install → lint → typecheck → test → build on every PR
- [x] Branch protection on `main`; PR template; issue templates
- [x] ADR-0001 through ADR-0005 recording the stack decisions

**Portfolio value:** clean repo structure and CI badge from the first week.

## Phase 1 — MVP list builder

Goal: build, validate and save a list on the device with the sample game data, on a live site. No
account needed.

- [ ] Catalogue and list Zod schemas in `packages/shared` (see 04 and ADR-0012)
- [ ] Sample game data (original) as catalogue files, including nested options + seed script that
      validates them
- [ ] API: game systems, catalogues (read-only)
- [ ] Rules engine: points, unit caps, unique units, army limits, nested options
- [ ] Builder UI: unit browser with search and role filters, roster panel, points bar, inline errors
- [ ] Guest mode: save, open and delete lists in browser storage
- [ ] Reorder units in a list
- [ ] Text export
- [ ] Playwright E2E: create list → add units → see error → fix → save
- [ ] Accessibility pass (keyboard, screen-reader labels, contrast)
- [ ] Error paths: friendly messages, a full or blocked browser storage never loses the open list,
      error-case tests for every route
- [ ] Choose hosting and set the monthly ceiling
- [ ] Production environment, managed Postgres with backups (your setup), deploy pipeline from `main`
- [ ] Uptime monitor with alerts; Sentry release tracking
- [ ] Short privacy notice (covers Sentry), "unofficial" disclaimer and contact address

## Phase 2 — Accounts, sharing, real data

- [ ] Auth (email + one OAuth provider), invite-only sign-up (ADR-0011); migrate guest lists into the
      account on sign-up
- [ ] API: rosters (CRUD) for signed-in users, with tests that one user cannot read or change another's
- [ ] A failed save to the server keeps the list locally and offers retry
- [ ] Revocable share links with a read-only page for signed-in users and a generic link preview
      (ADR-0010); after signing in, the user returns to the shared list
- [ ] Tests that signed-out visitors and revoked links cannot read a shared list
- [ ] Duplicate list; list history
- [ ] Rules engine: effects and resources, with sample data that uses each kind; "Not fully checked"
      status
- [ ] `packages/data-import`: in-browser BattleScribe converter (XML and JSON) + import UI that takes
      several files and names missing ones; on-device storage; snapshot saving for imported lists
- [ ] Compare converted points and limits with known lists, on Alan's machine only; no real data in the
      repo or CI
- [ ] Import safety tests: oversized file, zip bomb, malformed XML or JSON, circular links,
      storage full, unsupported version
- [ ] Test that the API receives only the list snapshot, and Sentry and analytics receive no imported
      content
- [ ] Update a list to a newer data version, showing what changed first
- [ ] Rate limiting, audit of auth flows
- [ ] Before accounts go live: full privacy policy and terms; documented restore drill
- [ ] Before imports go live: review the publisher's current IP policy, document the takedown process,
      and make import possible to switch off by config

## Phase 3 — Harden and grow

Goal: ready for people beyond the first group of friends.

- [ ] Staging environment
- [ ] Scheduled synthetic Playwright checks against production, full alert rules and channels,
      post-deploy smoke test (see 07)
- [ ] `docs/runbook.md`; fire drill on staging to prove alerts reach you
- [ ] Basic privacy-friendly analytics
- [ ] PWA: installable, works offline for saved lists
- [ ] Performance budget and Lighthouse checks in CI
- [ ] Review the publisher's IP policy again before promoting the site more widely

## Phase 4 — Mobile app

- [ ] `apps/mobile` with Expo, reusing `packages/shared` and the API
- [ ] Builder flow optimised for touch; offline lists sync
- [ ] Store listings (TestFlight / Play internal testing first)

## Later / ideas

- Collection tracking ("what do I own vs. need")
- List comparison and diff ("what changed since the points update?")
- Tournament list submission
- Keyboard command palette for power users
- More game systems via data import
