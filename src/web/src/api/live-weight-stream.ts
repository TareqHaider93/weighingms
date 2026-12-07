import { ApiError, type ApiClient } from "./api-client";
import {
  weightPath,
  type LiveWeightReader,
  type ScaleReadingBody,
  type WeighingContext,
} from "./live-weight";

/**
 * The reader that watches the scale's stream.
 *
 * **Why a stream and not a poll.** The confirmation gate judges stability from the reading the
 * **stream** holds, and only the stream route subscribes to the device — the polled route answers
 * with a reading it fetched but never starts the poll that fills the stream's held reading. So a
 * polling-only reader leaves the gate stuck at `READING_NOT_STABLE` for ever, and the OK key never
 * enables. Watching the stream is what makes the weighing finishable.
 *
 * **Why not `EventSource`.** The stream route is behind the session guard, and the browser's
 * `EventSource` cannot send an `Authorization` header — so it would be refused with a 401 on every
 * connection. The client opens the stream with `fetch` instead, carries the bearer token in the
 * request's own header, and reads the frames off the response body.
 */

/** The reader's options. */
export interface StreamingLiveWeightReaderOptions {
  /** The client the reader calls. */
  readonly client: ApiClient;
}

/**
 * The path of one scale's stream route, with the weighing context in the query.
 *
 * It is the weight route's path without its last segment, so the context is carried the same way
 * the polled route carries it.
 */
export function streamPath(scaleId: string, context: WeighingContext): string {
  const path = weightPath(scaleId, context);
  const query = path.slice(path.indexOf("?"));
  return `/scales/${encodeURIComponent(scaleId)}/stream${query}`;
}

/**
 * Builds the reader that watches the scale's stream.
 *
 * The reader falls back to the polled reader when the client has no stream to offer — a test fake,
 * for instance. A client that cannot watch says so through `isSupported`, and the panel polls
 * instead rather than pretending to be live.
 */
export function createStreamingLiveWeightReader({
  client,
}: StreamingLiveWeightReaderOptions): LiveWeightReader {
  const open = client.stream;

  if (open === undefined) {
    // There is no stream to watch, so the reader watches the weight route instead. It says so
    // through `isSupported`, so the panel knows it is polling.
    return {
      isSupported: false,
      async read(scaleId, context) {
        return await client.get<ScaleReadingBody>(weightPath(scaleId, context));
      },
      watch(scaleId, context, onReading, onError) {
        let isRunning = true;

        const poll = async (): Promise<void> => {
          try {
            const reading = await client.get<ScaleReadingBody>(
              weightPath(scaleId, context),
            );
            if (!isRunning) {
              return;
            }
            onReading(reading);
          } catch (error) {
            if (!isRunning) {
              return;
            }
            onError(error);
          }
        };

        void poll();
        const handle = setInterval(() => {
          void poll();
        }, 100);
        handle.unref?.();

        return () => {
          isRunning = false;
          clearInterval(handle);
        };
      },
    };
  }

  return {
    isSupported: true,

    async read(scaleId, context) {
      return await client.get<ScaleReadingBody>(weightPath(scaleId, context));
    },

    watch(scaleId, context, onReading, onError) {
      let isRunning = true;

      const stop = open(
        streamPath(scaleId, context),
        (event) => {
          if (!isRunning) {
            return;
          }
          if (event.event === "error") {
            // The device's failure is reported as an event, not as a broken connection: the stream
            // stays open and the panel shows "scale unavailable".
            onError(
              new ApiError("SCALE_UNAVAILABLE", "The scale is not answering", {
                isUnreachable: true,
              }),
            );
            return;
          }

          const reading = parseReading(event.data);
          if (reading === null) {
            return;
          }
          onReading(reading);
        },
        (error) => {
          if (!isRunning) {
            return;
          }
          onError(error);
        },
      );

      return () => {
        isRunning = false;
        stop();
      };
    },
  };
}

/**
 * Reads a reading off the stream's frame.
 *
 * A frame that cannot be read is skipped rather than shown: the panel is fed readings, and a
 * frame it cannot understand is not a reading.
 */
function parseReading(data: string): ScaleReadingBody | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(data) as unknown;
  } catch {
    return null;
  }

  if (typeof parsed !== "object" || parsed === null) {
    return null;
  }
  const body = parsed as Partial<ScaleReadingBody>;
  if (typeof body.netMg !== "number" || typeof body.isStable !== "boolean") {
    return null;
  }
  return body as ScaleReadingBody;
}
