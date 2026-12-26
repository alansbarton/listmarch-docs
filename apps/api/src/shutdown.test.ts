import { EventEmitter } from "node:events";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { buildApp } from "./app.js";
import { handleShutdown } from "./shutdown.js";

function setUp(close: () => Promise<void>) {
  const { log, server } = buildApp({ LOG_LEVEL: "silent" });
  const events = new EventEmitter();
  const exit = vi.fn();
  const closeApp = vi.fn(close);
  const proc = Object.assign(events, { exit }) as unknown as NodeJS.Process;

  handleShutdown({ close: closeApp, log, server }, proc);

  return { events, exit, closeApp };
}

describe("handleShutdown", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each(["SIGTERM", "SIGINT"])("waits for requests to finish on %s", async (signal) => {
    let finishRequests = () => {};
    const { events, exit } = setUp(() => new Promise((resolve) => (finishRequests = resolve)));

    events.emit(signal);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(exit).not.toHaveBeenCalled();

    finishRequests();
    await vi.advanceTimersByTimeAsync(0);
    expect(exit).toHaveBeenCalledExactlyOnceWith(0);
  });

  it.each(["uncaughtException", "unhandledRejection"])("reports failure on %s", async (event) => {
    const { events, exit } = setUp(() => Promise.resolve());

    events.emit(event, new Error("bug"));
    await vi.advanceTimersByTimeAsync(0);

    expect(exit).toHaveBeenCalledExactlyOnceWith(1);
  });

  it("exits anyway if requests never finish", async () => {
    const { events, exit } = setUp(() => new Promise(() => {}));

    events.emit("SIGTERM");
    await vi.advanceTimersByTimeAsync(10_000);

    expect(exit).toHaveBeenCalledExactlyOnceWith(1);
  });

  it("reports failure if closing fails", async () => {
    const { events, exit } = setUp(() => Promise.reject(new Error("cannot close")));

    events.emit("SIGTERM");
    await vi.advanceTimersByTimeAsync(0);

    expect(exit).toHaveBeenCalledExactlyOnceWith(1);
  });

  it("only shuts down once", async () => {
    const { events, exit, closeApp } = setUp(() => Promise.resolve());

    events.emit("SIGINT");
    events.emit("SIGINT");
    await vi.advanceTimersByTimeAsync(0);

    expect(closeApp).toHaveBeenCalledOnce();
    expect(exit).toHaveBeenCalledOnce();
  });
});

describe("handleShutdown with a real server", () => {
  it("finishes the current request, then exits without waiting for its connection", async () => {
    const app = buildApp({ LOG_LEVEL: "silent" });
    const events = new EventEmitter();
    const exited = new Promise((resolve) => {
      handleShutdown(app, Object.assign(events, { exit: resolve }) as unknown as NodeJS.Process);
    });
    app.get("/slow", async () => {
      events.emit("SIGTERM");
      await new Promise((resolve) => setTimeout(resolve, 200));
      return { done: true };
    });
    const address = await app.listen({ port: 0 });

    // fetch keeps its connection open for reuse, as a browser would.
    const response = await fetch(`${address}/slow`);

    expect(await response.json()).toEqual({ done: true });
    expect(await exited).toBe(0);
  }, 3_000);
});
