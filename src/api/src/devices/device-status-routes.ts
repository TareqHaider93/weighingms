import { Router } from "express";

import { requireSession } from "../auth/auth-middleware";
import type { AuthService } from "../auth/auth-service";

import type { DeviceStatusService } from "./device-status-service";

/**
 * `GET /devices/status`. Mounted under `/devices`.
 *
 * This is the route the operator's UI drives (unit 011): it reads the status strip and renders the
 * five indicators. It needs a signed-in operator, like every other operator-facing route.
 *
 * The read never calls a device. It answers from the states the service holds, which were
 * refreshed on the timer, so a slow device cannot make the strip slow and a device the station has
 * stopped hearing from is shown as unknown rather than as ready.
 */

export function createDeviceStatusRouter(
  service: DeviceStatusService,
  auth: Pick<AuthService, "authenticate">,
): Router {
  const router = Router();

  router.get("/status", requireSession(auth), (_req, res) => {
    const snapshot = service.status();
    res.json({
      devices: snapshot.devices,
      orgatexLinkAt: snapshot.orgatexLinkAt,
      readAt: snapshot.readAt,
    });
  });

  return router;
}
