import { waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { createApiClient, type StreamEvent } from "./api-client";
import type { ScaleReadingBody, WeighingContext } from "./live-weight";
import {
  createStreamingLiveWeightReader,
  streamPath,
} from "./live-weight-stream";

/** The context the reader classifies against. */
const CONTEXT: WeighingContext = {
  targetMg: 94_000,
  toleranceMg: 470,
  scale: {
    scaleId: "scale-1",
    name: "Precision Scale",
    capacityMg: 3_000_000,
    resolutionMg: 1,
    displayDecimals: 4,
    isConnected: true,
  },
};

/** A reading, as the station writes it on the stream. */
function readingBody(netMg: number): ScaleReadingBody {
  return {
    scaleId: "scale-1",
    grossMg: netMg,
    netMg,
    tareMg: 0,
    isStable: true,
    readAt: "2026-01-01T00:00:00.000Z",
    lagMs: 12,
  };
}

/**
 * A `fetch` that answers with a body of the given frames.
 *
 * The frames are handed over in the chunks given, so a test can prove that a frame split across
 * two chunks is still read as one frame.
 */
function fakeFetch(chunks: readonly string[]): typeof globalThis.fetch {
  let index = 0;

  return (async () =>
    ({
      ok: true,
      status: 200,
      body: {
        getReader() {
          return {
            async read() {
              if (index >= chunks.length) {
                return { done: true, value: undefined };
              }
              const value = chunks[index];
              index += 1;
              return { done: false, value: new TextEncoder().encode(value) };
            },
          };
        },
      },
      async json() {
        return {};
      },
    }) as unknown as Response) as unknown as typeof globalThis.fetch;
}

describe("the streaming live-weight reader", () => {
  it("builds the stream path with the weighing context in the query", () => {
    const path = streamPath("scale-1", CONTEXT);

    expect(path.startsWith("/scales/scale-1/stream?")).toBe(true);
    expect(path).toContain("target=94000");
    expect(path).toContain("tolerance=470");
    expect(path).toContain("capacity=3000000");
  });

  it("reads a reading off a data frame", async () => {
    const events: StreamEvent[] = [];
    const client = createApiClient({
      baseUrl: "http://station.test",
      fetch: fakeFetch([`data: ${JSON.stringify(readingBody(94_010))}\n\n`]),
    });

    const stop = client.stream?.(
      "/scales/scale-1/stream",
      (event) => {
        events.push(event);
      },
      () => undefined,
    );

    await waitFor(() => {
      expect(events).toHaveLength(1);
    });
    stop?.();

    expect(events[0]?.data).toContain("94010");
  });

  it("says it can watch when the client offers a stream", () => {
    const client = createApiClient({
      baseUrl: "http://station.test",
      fetch: fakeFetch([]),
    });

    expect(createStreamingLiveWeightReader({ client }).isSupported).toBe(true);
  });

  it("falls back to polling when the client has no stream to offer", () => {
    const client = {
      baseUrl: "http://station.test",
      async get<T>(): Promise<T> {
        return readingBody(1) as T;
      },
      async post<T>(): Promise<T> {
        return readingBody(1) as T;
      },
    };

    const reader = createStreamingLiveWeightReader({ client });

    expect(reader.isSupported).toBe(false);
  });

  it("hands a frame's reading to the callback, and reports an error frame as a failure", async () => {
    const readings: ScaleReadingBody[] = [];
    const errors: unknown[] = [];

    const client = createApiClient({
      baseUrl: "http://station.test",
      fetch: fakeFetch([
        `data: ${JSON.stringify(readingBody(94_010))}\n\n`,
        `event: error\ndata: ${JSON.stringify({ code: "SCALE_UNAVAILABLE" })}\n\n`,
      ]),
    });

    const reader = createStreamingLiveWeightReader({ client });

    // The watch is stopped **after** the frames have been read: stopping it aborts the request, and
    // the frames would never arrive.
    const stop = reader.watch(
      "scale-1",
      CONTEXT,
      (reading) => {
        readings.push(reading);
      },
      (error) => {
        errors.push(error);
      },
    );

    await waitFor(() => {
      expect(errors).toHaveLength(1);
    });
    stop();

    expect(readings).toHaveLength(1);
    expect(readings[0]?.netMg).toBe(94_010);
  });

  it("reads a frame that was split across two chunks as one frame", async () => {
    const readings: ScaleReadingBody[] = [];
    const body = `data: ${JSON.stringify(readingBody(94_020))}\n\n`;

    const client = createApiClient({
      baseUrl: "http://station.test",
      fetch: fakeFetch([body.slice(0, 20), body.slice(20)]),
    });

    const reader = createStreamingLiveWeightReader({ client });

    const stop = reader.watch(
      "scale-1",
      CONTEXT,
      (reading) => {
        readings.push(reading);
      },
      () => undefined,
    );

    await waitFor(() => {
      expect(readings).toHaveLength(1);
    });
    stop();

    expect(readings[0]?.netMg).toBe(94_020);
  });

  it("stops handing over readings once the watch is stopped", async () => {
    const readings: ScaleReadingBody[] = [];

    const client = createApiClient({
      baseUrl: "http://station.test",
      fetch: fakeFetch([
        `data: ${JSON.stringify(readingBody(94_030))}\n\n`,
        `data: ${JSON.stringify(readingBody(94_040))}\n\n`,
      ]),
    });

    const reader = createStreamingLiveWeightReader({ client });

    const stop = reader.watch(
      "scale-1",
      CONTEXT,
      (reading) => {
        readings.push(reading);
      },
      () => undefined,
    );

    await waitFor(() => {
      expect(readings.length).toBeGreaterThan(0);
    });
    stop();

    const countAtStop = readings.length;
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(readings).toHaveLength(countAtStop);
  });
});
