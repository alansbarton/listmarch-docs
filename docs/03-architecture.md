# Architecture

> Status: proposed · Last updated: 2026-12-23

## System overview

```mermaid
flowchart LR
  subgraph Clients
    W[Web app<br/>Next.js]
    M[Mobile app<br/>Expo · later]
  end
  subgraph Backend
    A[API<br/>Fastify + Prisma]
    J[Background jobs<br/>later]
  end
  DB[(PostgreSQL)]
  C[(Redis cache · later)]

  W -- HTTPS / JSON --> A
  M -- HTTPS / JSON --> A
  A --> DB
  A -.-> C
  J --> DB
  SH[[packages/shared<br/>Zod schemas + rules engine]]
  SH -. imported by .- W
  SH -. imported by .- A
  SH -. imported by .- M
```

**Key idea:** the **rules engine lives in `packages/shared`** as pure TypeScript functions.

- The **client** runs it on every change, so feedback is instant (no network round trip).
- The **API** runs the same code on save, so it's the authoritative check. This starts in Phase 2, when
  lists can be saved to an account. In Phase 1, lists stay on the user's device.
- Same code, same results, tested once.
- **Exception, imported data:** catalogues a user imports stay in their browser, so the API cannot
  run the rules engine on those lists. It validates their shape and size with Zod, and the browser
  result is shown as unverified by the server.

## Repository layout (monorepo)

```
listmarch/
├── apps/
│   ├── web/              # Next.js app (UI, pages, client state)
│   ├── api/              # Fastify API (routes, services, Prisma)
│   │   ├── prisma/       # schema.prisma, migrations, seed
│   │   └── src/
│   │       ├── modules/  # one folder per feature: rosters/, catalogues/, auth/
│   │       │   └── rosters/
│   │       │       ├── rosters.routes.ts      # HTTP layer
│   │       │       ├── rosters.service.ts     # business logic
│   │       │       ├── rosters.repository.ts  # database access (Prisma)
│   │       │       └── rosters.test.ts
│   │       ├── plugins/  # request IDs, db, auth, cors, error handling
│   │       ├── app.ts    # creates the API; tests use this directly
│   │       ├── config.ts # env vars validated with Zod
│   │       ├── server.ts # starts it
│   │       └── shutdown.ts # stops it cleanly
│   └── mobile/           # Expo app (Phase 4)
├── packages/
│   ├── shared/           # Zod schemas, types, rules engine (+ tests)
│   ├── data-import/      # BattleScribe → Listmarch converter; runs in the browser (Phase 2)
│   └── config/           # shared tsconfig / eslint presets
├── docs/                 # these planning docs + adr/
├── .github/workflows/    # CI
├── docker-compose.yml    # local Postgres (+ Redis later)
└── README.md
```

### API layering (routes → service → repository)

- **Routes:** parse and validate input (Zod), call the service, shape the response. No business logic.
- **Service:** business rules, calls to the shared rules engine, authorisation checks.
- **Repository:** the only layer that talks to Prisma. Easy to swap with an in-memory version in tests.

If you're coming from PHP: think controller → model logic → data access. The difference is that each
layer is a typed, testable module.

## API design

- REST + JSON, versioned under `/api/v1`
- Resources: `game-systems`, `catalogues`, `rosters`, `rosters/:id/share`, `auth/*`
- A catalogue holds a whole faction, units included, and is fetched in one request. The list endpoint
  returns only keys and names. See ADR-0012
- Errors use one consistent shape: `{ error: { code, message, details?, requestId } }`
- Phase 1 exposes game data only, and it is read-only. `rosters` and `auth` arrive together in Phase 2
- Every `rosters` endpoint requires a signed-in user and only touches that user's rosters. The one
  exception is a shared list: any signed-in user with its share link can read it
- Game data is read for a specific data version; the latest is the default
- OpenAPI spec generated from the Zod schemas; docs served at `/docs`
- Pagination on list endpoints (cursor-based)

## Scalability plan

Scale as needed, not in advance. Record each step as an ADR when you take it.

| Stage | Trigger | Change |
| --- | --- | --- |
| 1. Launch | none | One API instance, managed Postgres, CDN for the web app |
| 2. Growth | API CPU or latency rises | **Stateless API** (sessions in DB/cookies) → run 2+ instances behind a load balancer |
| 3. Read-heavy | Game data reads dominate | Cache catalogues (HTTP cache headers, then Redis); a published one never changes |
| 4. Public sharing, if ever allowed | Many anonymous reads | Needs a new ADR (see ADR-0010); then cache public list pages at the CDN edge |
| 5. Big | DB load | Read replicas, connection pooling (PgBouncer / provider pooler), indexes found with query monitoring |

Things built in from day one so scaling stays possible:

- API holds **no in-memory state** between requests
- **Env-based config**, so nothing is hardcoded per environment
- **Database migrations** only. No manual schema edits in production
- **Health check** endpoints (`/health`, `/health/ready`) for load balancers and uptime monitors
- **Structured logging** (Fastify's pino) with request IDs
- **Error tracking and alerting** from the first deploy. See 07-error-handling-and-monitoring.md
- **Rate limiting** on auth and write endpoints

## Environments

| Env | Purpose | Database |
| --- | --- | --- |
| local | Development | Docker Postgres on your machine |
| test (CI) | Automated tests | Throwaway Postgres in GitHub Actions |
| staging | Preview before release | Separate managed DB, seeded data |
| production | Live site | Managed Postgres with automated backups |

Production goes live at the end of Phase 1; staging follows in Phase 3. See ADR-0009.

You run migrations against staging and production yourself (`prisma migrate deploy`). CI only
checks that migrations apply cleanly to a fresh database.

**Deploy order.** Merging to `main` deploys the code automatically, so run a PR's migration before
merging it. The migration must also work with the code that is already live: add new columns first, and
remove old ones in a later PR.

## Security baseline

- HTTPS everywhere; secure, httpOnly, sameSite cookies for sessions
- Input validated with Zod at every boundary; Prisma parameterises queries
- CORS restricted to known origins
- Secrets in the host's secret manager, never in git (`.env.example` documents them)
- Dependabot + `pnpm audit` in CI
