# Error handling & monitoring

> Goal: **we find out something broke before any user reports it**, and we have enough context to
> fix it fast. Status: proposed · Last updated: 2026-12-23

## Principles

1. **No silent failures.** Every error is either handled with a clear message to the user or
   reported to monitoring, and usually both.
2. **Fail loudly in development, gracefully in production.** Developers see full stack traces;
   users see a friendly message and a reference ID, never a raw error.
3. **One error shape everywhere.** The API, web and mobile apps all speak the same error format.
4. **Every error is traceable.** A request ID links the user's screen, the API log line and the
   error report.
5. **Alerts are actionable.** If an alert fires and nobody needs to do anything, tune it or delete it.

## The layers

```mermaid
flowchart TB
  U[User action] --> FE[Web / mobile app]
  FE -- request + x-request-id --> API[Fastify API]
  API --> DB[(PostgreSQL)]
  FE -. errors + traces .-> ET[Error tracking<br/>Sentry]
  API -. errors + traces .-> ET
  API -. structured logs .-> LOG[Log aggregation]
  UP[Uptime + synthetic checks] -- "uptime: 1–5 min, synthetic: about 30 min" --> FE
  UP -- /health, /health/ready --> API
  ET --> AL[Alerts<br/>email · push · Slack/Discord]
  LOG --> AL
  UP --> AL
```

### 1. Shared error model (`packages/shared`)

- A typed `AppError` with `code` (e.g. `NOT_FOUND`, `VALIDATION_FAILED`), HTTP `status` (set by the
  code), user-safe `message`, optional `details`, and an `expose` flag (whether the message is safe to
  show users).
- API error response shape (documented in OpenAPI):
  ```json
  { "error": { "code": "VALIDATION_FAILED", "message": "Points limit must be at least 100.",
               "details": { "field": "pointsLimit" }, "requestId": "req_8f3k2" } }
  ```
- Codes are a Zod enum, so the frontend can switch on them with full type safety.

### 2. API (Fastify)

- **Global error handler** (`setErrorHandler`):
  - Requests that fail a route's Zod schema → 400, naming the first invalid field
  - A Zod error anywhere else → 500, because our own data is wrong
  - Requests Fastify refuses (broken JSON, too large) → their 4xx status, code `BAD_REQUEST`
  - `AppError` → its status and code
  - Prisma known errors mapped (e.g. unique violation → 409, record not found → 404)
  - Anything else → 500, generic message, **reported to Sentry**, full detail logged
- **Not-found handler** for unknown routes, using the same shape
- **Request IDs:** generated per request (or taken from `x-request-id`, if it is short and has only
  safe characters), included in every log line,
  every error response and every Sentry event
- **Process-level safety nets:** `unhandledRejection` and `uncaughtException` are logged and reported,
  then the process exits cleanly so the host restarts it (no limping along in a broken state)
- **Graceful shutdown** on SIGTERM: stop accepting requests, finish in-flight ones, close the DB pool
- **Startup checks:** env vars validated with Zod; the app refuses to start on bad config (a loud
  failure at deploy time, not a quiet one at 2 a.m.)
- **Health endpoints:**
  - `/health`: liveness (is the process up?)
  - `/health/ready`: readiness (can it reach the database?), used by the host and uptime monitor
- **Timeouts** on DB queries and outbound calls, so a hang becomes an error we can see

### 3. Web app (Next.js)

- **Error boundaries:** `error.tsx` per route segment and `global-error.tsx` at the root. They show
  a friendly fallback with a "Try again" button and the reference ID, and report to Sentry.
- `not-found.tsx` for 404s
- **API client wrapper:** every fetch goes through one function that parses the error shape, maps
  codes to friendly messages, and reports unexpected failures (5xx, network errors, bad JSON)
- **TanStack Query** global `onError`: toasts for recoverable errors, automatic retries with backoff
  for network blips (but no retries on 4xx)
- **Form errors** are shown inline next to the field, using the API's `details.field`
- **Unsaved work protection:** a failed save keeps the user's list locally and offers retry, so a
  user never loses a list to an error
- Uploaded **source maps** (privately, to Sentry only), so stack traces point at real code

### 4. Mobile app (Phase 4)

- Sentry's React Native SDK, with the same error shape and API client logic as the web app via
  `packages/shared`

## Monitoring & alerting: knowing first

| What | Tool (proposed) | Catches |
| --- | --- | --- |
| **Error tracking** (frontend + API) | **Sentry** | Exceptions, with stack trace, user action breadcrumbs, release, browser/OS |
| **Performance tracing** | Sentry Performance | Slow pages, slow endpoints, slow queries |
| **Session replay** (optional, privacy-masked) | Sentry Replay | What the user did right before an error |
| **Uptime** | Better Stack, UptimeRobot, or similar | Site or API down, SSL expiring |
| **Synthetic checks** | Playwright running on a schedule (GitHub Actions cron) against production | "The site is up but the builder is broken." Logs in, builds a list, saves it |
| **Logs** | Fastify's pino (JSON) → host's log viewer or a log service (Better Stack, Axiom, Grafana Loki) | Context around errors; trends |
| **Database** | Managed Postgres metrics + slow-query log | Connection exhaustion, slow queries, disk filling |
| **Client-side vitals** | Web Vitals → Sentry | Real-user performance regressions |

Check current free tiers and pricing when choosing. Sentry and most uptime tools have free plans
suitable for launch.

### Alert rules (starting point)

| Severity | Condition | Channel |
| --- | --- | --- |
| **Critical** | Site/API down for 2+ min · health/ready failing · synthetic check fails twice in a row · error rate spike after a deploy | Phone push + email |
| **High** | New error type first seen in production · 5xx rate above 1% for 5 min · DB connections above 80% | Push / Slack/Discord |
| **Low** | Slow endpoint trend · error that has resolved and come back (regression) | Daily digest |

- Sentry **release tracking**: each deploy is tagged with the git SHA, so you see "this error started
  in v0.4.2" and can roll back
- **Deploy gate:** after a production deploy, a smoke test runs; if it fails, you're alerted
  immediately (and later, auto-rollback)

## Privacy

- Scrub emails, tokens, cookies and passwords from logs and Sentry events (Sentry's data scrubbing
  plus our own `beforeSend`)
- Session replay masks all text and inputs by default
- Mention error tracking in the privacy policy

## Runbook (`docs/runbook.md`, created in Phase 3)

For each alert: what it means, how to check it, how to fix or roll back. Include how to:

- Find a user's error from a reference ID (search the request ID in Sentry or the logs)
- Roll back a deploy
- Restore the database from backup (you own this step)
- Post a status update if the site is down

## Testing the error paths

- API tests cover the error cases for every route (400, 401/403, 404, 409, 500)
- A test-only route (dev/staging only) throws on purpose, to verify Sentry and alerts work end to end
- E2E test: API returns 500 → user sees friendly message and keeps their unsaved list
- Before launch, a fire drill: break staging on purpose and confirm the alert reaches you
