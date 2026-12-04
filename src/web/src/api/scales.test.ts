import { describe, expect, it } from "vitest";

import { createFakeApiClient } from "../test/fakes";
import { HEAVY_DUTY_SCALE, PRECISION_SCALE } from "../test/weighing-fixtures";
import { listScales, scaleById } from "./scales";

/**
 * The tests of the scale list boundary.
 *
 * The UI needs each scale's capacity, resolution and decimals — the three facts that decide how a
 * weight is written on screen — so the list must come from the station rather than from a literal.
 */

describe("the scale list", () => {
  it("reads the scales from the scales route", async () => {
    const client = createFakeApiClient([
      {
        path: "/scales",
        method: "GET",
        body: { scales: [PRECISION_SCALE, HEAVY_DUTY_SCALE] },
      },
    ]);

    const scales = await listScales(client);

    expect(scales).toHaveLength(2);
    expect(scales[0]?.scaleId).toBe("precision");
    expect(scales[1]?.scaleId).toBe("heavy-duty");
    expect(client.calls[0]?.path).toBe("/scales");
  });

  it("finds the scale with the given id", () => {
    const found = scaleById([PRECISION_SCALE, HEAVY_DUTY_SCALE], "heavy-duty");

    expect(found?.name).toBe("Heavy-Duty Scale");
    expect(found?.capacityMg).toBe(32_000_000);
    expect(found?.resolutionMg).toBe(1_000);
    expect(found?.displayDecimals).toBe(3);
  });

  it("has no scale when the station does not have it", () => {
    const found = scaleById([PRECISION_SCALE], "bench-scale");

    expect(found).toBeNull();
  });
});
