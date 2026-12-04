import { Router } from "express";

import { requireSession } from "../auth/auth-middleware";
import type { AuthService } from "../auth/auth-service";

import type { ScannerService } from "./scanner-service";

/**
 * `GET /scanner/scans`, `GET /scanner/scans/stream` and `GET /scanner/last`. Mounted under
 * `/scanner`.
 *
 * These are the routes the operator's UI drives (unit 011): it watches the scans that arrive, and
 * it shows the last scan it read. Every route needs a signed-in operator.
 *
 * The live stream travels as server-sent events, for the same reason the live weight does: the
 * scans are one-way and plain HTTP is enough.
 */

/** The scan as the browser receives it. */
function scanBody(scanned: {
  event: { eventId: string; type: string; code: string; scannedAt: string };
  receivedAt: string;
}): Record<string, unknown> {
  return {
    eventId: scanned.event.eventId,
    type: scanned.event.type,
    code: scanned.event.code,
    scannedAt: scanned.event.scannedAt,
    receivedAt: scanned.receivedAt,
  };
}

export function createScannerRouter(
  service: ScannerService,
  auth: Pick<AuthService, "authenticate">,
): Router {
  const router = Router();

  /**
   * The scans the station has read and nobody has taken yet, oldest first.
   *
   * A scan the station could not read is reported in `failures` rather than in `scans`: it was not
   * understood, and nothing else changed because of it.
   */
  router.get("/scans", requireSession(auth), (_req, res) => {
    const read = service.takeScans();
    res.json({
      scans: read.scans.map(scanBody),
      failures: read.failures.map((failure) => ({
        type: failure.type ?? null,
        code: failure.code ?? null,
        reason: failure.reason,
      })),
    });
  });

  /**
   * The live stream of scans.
   *
   * The stream is one-way — the scanner pushes scans and the browser never sends anything back on
   * it — so the connection stays open and each scan is written as it arrives.
   */
  router.get("/scans/stream", requireSession(auth), (req, res) => {
    res.status(200);
    res.setHeader("content-type", "text/event-stream");
    res.setHeader("cache-control", "no-cache");
    res.setHeader("connection", "keep-alive");
    // The browser's EventSource reconnects on its own after a dropped connection; without this the
    // proxy in front of the station may hold the response instead of letting it through.
    res.flushHeaders?.();

    const stop = service.watch(
      (scanned) => {
        res.write(`data: ${JSON.stringify(scanBody(scanned))}\n\n`);
      },
      (failure) => {
        // The device's failure is reported as an event rather than a broken connection, so the
        // browser can show "the scan could not be read" and keep the stream open.
        res.write(
          `event: error\ndata: ${JSON.stringify({
            code: "SCAN_CODE_UNKNOWN",
            reason: failure.reason,
          })}\n\n`,
        );
      },
    );

    // The connection is closed when the browser goes away; the watching stops with it.
    req.on("close", () => {
      stop();
    });
  });

  router.get("/last", requireSession(auth), (_req, res) => {
    const last = service.lastScan();
    if (last === null) {
      res.json({ scan: null });
      return;
    }
    res.json({
      scan: {
        eventId: last.eventId,
        type: last.type,
        code: last.code,
        scannedAt: last.scannedAt,
      },
    });
  });

  return router;
}
