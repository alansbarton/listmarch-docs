# @listmarch/api

The Fastify API. See [Architecture](../../docs/03-architecture.md) for its structure.

Run `pnpm dev` from the repo root, then open <http://127.0.0.1:3001/health>.

- `src/config.ts`: environment variables, checked at startup. The API refuses to start if one is wrong
- `src/app.ts`: creates the API. Tests use this directly
- `src/server.ts`: starts it, and `src/shutdown.ts` stops it cleanly
- `src/plugins/`: behaviour shared by every route, such as error handling and request IDs
- `src/modules/`: one folder per feature

To report a problem from a route or service, throw an `AppError` from `@listmarch/shared`. Users see its
message. Any other error becomes a 500 with a generic message, and the full error goes to the log.

Settings and their defaults are listed in [.env.example](.env.example). To change one locally, copy that
file to `.env`.

Logs are JSON, one line per event. `pnpm dev` passes them through `pino-pretty` to make them readable.
