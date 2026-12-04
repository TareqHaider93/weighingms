import type { ApiClient } from "./api-client";
import type {
  ScaleListBody,
  ScaleReadingBody,
  ScaleSummary,
  WeighingContext,
} from "./live-weight";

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

/**
 * The answer to a re-tare.
 *
 * The reading is the one the scale took **right after** the tare, and the tare is the one now in
 * force. The station refuses a tare whose reading did not actually go to zero, so a reading that
 * comes back here is a tare that took effect.
 */
export interface TareOutcome {
  /** The reading the scale took right after the tare. */
  readonly reading: ScaleReadingBody;
  /** The tare in force after the command, in whole milligrams. */
  readonly tareMg: number;
}

/**
 * Tares a scale (FR-18).
 *
 * The weighing context goes with the command because the station classifies the reading it takes
 * afterwards against the component's own target: the operator has to see **the same band** the
 * confirmation would be judged against, and a reading classified against no target would show no
 * band at all.
 *
 * The tare is the gross weight the scale now treats as zero, so the reading that comes back has
 * the tare as its new zero point.
 */
export async function tareScale(
  client: ApiClient,
  scaleId: string,
  context: WeighingContext,
): Promise<TareOutcome> {
  const body = await client.post<unknown>(
    `/scales/${encodeURIComponent(scaleId)}/tare`,
    {
      target: context.targetMg,
      tolerance: context.toleranceMg,
      scale: {
        id: context.scale.scaleId,
        name: context.scale.name,
        capacity: context.scale.capacityMg,
        resolution: context.scale.resolutionMg,
        displayDecimals: context.scale.displayDecimals,
      },
    },
  );

  const record =
    typeof body === "object" && body !== null
      ? (body as Record<string, unknown>)
      : {};

  return {
    reading: {
      scaleId,
      grossMg: numberOf(record["grossMg"]),
      netMg: numberOf(record["netMg"]),
      tareMg: numberOf(record["tareMg"]),
      isStable: record["isStable"] === true,
      readAt: typeof record["readAt"] === "string" ? record["readAt"] : "",
      lagMs: numberOf(record["lagMs"]),
    },
    tareMg: numberOf(record["tareMg"]),
  };
}

/** A number off the wire, or zero when there is none. */
function numberOf(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}
