import type { Server } from "node:http";

import type { FastifyBaseLogger } from "fastify";

const SHUTDOWN_TIMEOUT_MS = 10_000;
const IDLE_CHECK_MS = 100;

/**
 * Stops the API cleanly when the host asks it to, or after an error nothing else caught.
 *
 * Fastify stops taking new requests and finishes the current ones. If that takes too long, the process
 * exits anyway so a restart is never blocked.
 */
export function handleShutdown(
  app: {
    close: () => Promise<unknown>;
    log: FastifyBaseLogger;
    server: Pick<Server, "closeIdleConnections">;
  },
  proc: Pick<NodeJS.Process, "on" | "exit"> = process,
): void {
  let exitCode = 0;
  let isStopping = false;

  async function stop(): Promise<void> {
    if (isStopping) return;
    isStopping = true;

    const timer = setTimeout(() => {
      app.log.error("Shutdown took too long, so requests were cut off");
      proc.exit(1);
    }, SHUTDOWN_TIMEOUT_MS);

    // Fastify closes the connections that are idle now. One that is busy now becomes idle when its request
    // finishes, and browsers and load balancers would then hold it open for reuse.
    const idleCheck = setInterval(() => {
      app.server.closeIdleConnections();
    }, IDLE_CHECK_MS);

    try {
      await app.close();
    } catch (error) {
      app.log.error({ err: error }, "Shutdown failed");
      exitCode = 1;
    }

    clearTimeout(timer);
    clearInterval(idleCheck);
    proc.exit(exitCode);
  }

  for (const signal of ["SIGTERM", "SIGINT"] as const) {
    proc.on(signal, () => {
      app.log.info({ signal }, "Shutting down");
      void stop();
    });
  }

  // After an error like this the process may be in a broken state, so it stops and the host restarts it.
  for (const event of ["uncaughtException", "unhandledRejection"] as const) {
    proc.on(event, (error: unknown) => {
      app.log.fatal({ err: error }, `Stopping after ${event}`);
      exitCode = 1;
      void stop();
    });
  }
}
