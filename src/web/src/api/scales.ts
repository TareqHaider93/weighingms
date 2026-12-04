import type { ApiClient } from "./api-client";
import type { ScaleListBody, ScaleSummary } from "./live-weight";

/**
 * The scale list, as `GET /scales` reports it.
 *
 * The UI reads the list to know each scale's capacity, resolution and decimals — the three facts
 * that decide how a weight is written on screen and how far along the band bar a weight sits. The
 * list is the API's own, so the UI never hard-codes a capacity.
 */

/** The scales the station may work with. */
export async function listScales(
  client: ApiClient,
): Promise<readonly ScaleSummary[]> {
  const body = await client.get<ScaleListBody>("/scales");
  return body.scales;
}

/**
 * The scale with this id, or null when the station does not have it.
 *
 * A scale that is not in the list is not a scale the station can weigh on, so the caller is told
 * so rather than being handed a made-up profile.
 */
export function scaleById(
  scales: readonly ScaleSummary[],
  scaleId: string,
): ScaleSummary | null {
  return scales.find((scale) => scale.scaleId === scaleId) ?? null;
}
