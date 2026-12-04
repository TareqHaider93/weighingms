import { describe, expect, it } from "vitest";

import type {
  ConfirmationGate,
  PrintResult,
  ScaleStatus,
  WritebackResult,
} from "../../api/device-failures";
import {
  FAILURE_CODES,
  STILL_WORKING,
  composeFailureBanners,
  confirmationBanners,
  failureBannerForCode,
  genericFailureBanner,
  printBanners,
  recipeBanner,
  scaleBanners,
  scannerBanner,
  stationBanner,
  writebackBanners,
} from "./degraded-states";
import type { BannerKind } from "./banner-model";

/**
 * The mapping from the API's answers onto the banners the operator sees.
 *
 * **The rule these tests exist for:** the station's answers are rendered as they came. Nothing is
 * inferred that the API did not say, and nothing that the API did say is hidden.
 */

function scaleStatus(overrides: Partial<ScaleStatus> = {}): ScaleStatus {
  return {
    scaleId: "precision",
    isConnected: true,
    calibrationDueDate: null,
    isCalibrationDue: false,
    isAvailable: true,
    isStable: true,
    ...overrides,
  };
}

function gate(overrides: Partial<ConfirmationGate> = {}): ConfirmationGate {
  return {
    scaleId: "precision",
    canConfirm: true,
    reasons: [],
    message: "",
    ...overrides,
  };
}

function writeback(overrides: Partial<WritebackResult> = {}): WritebackResult {
  return {
    batchId: "B-24187",
    state: "PENDING",
    confirmedAt: null,
    idempotencyKey: "digest",
    ...overrides,
  };
}

function print(overrides: Partial<PrintResult> = {}): PrintResult {
  return {
    batchId: "B-24187",
    state: "FAILED",
    idempotencyKey: "digest",
    isReprint: false,
    ticket: {
      batchId: "B-24187",
      orderNumber: "SO-7781",
      machine: "MV-01",
      shade: "Deep Navy",
      date: "2026-11-04",
      operator: "OP-12",
      statusLine: "Weighed",
      barcode: "B-24187",
      isReprint: false,
      components: [],
      fullNames: [],
    },
    ...overrides,
  };
}

describe("the scale's status", () => {
  it("raises no banner for a scale that is there", () => {
    expect(scaleBanners(scaleStatus())).toEqual([]);
  });

  it("raises no banner when there is no status yet", () => {
    expect(scaleBanners(null)).toEqual([]);
  });

  it("raises the scale-unavailable banner when the scale is not available", () => {
    const banners = scaleBanners(scaleStatus({ isAvailable: false }));

    expect(banners.map((one) => one.kind)).toEqual(["scaleUnavailable"]);
  });

  it("raises the scale-unavailable banner when the scale is not connected", () => {
    const banners = scaleBanners(
      scaleStatus({ isAvailable: false, isConnected: false }),
    );

    expect(banners.map((one) => one.kind)).toContain("scaleUnavailable");
  });

  it("raises the calibration banner when the scale is past its calibration", () => {
    const banners = scaleBanners(
      scaleStatus({
        isCalibrationDue: true,
        calibrationDueDate: "2026-11-01",
      }),
    );

    expect(banners.map((one) => one.kind)).toEqual(["calibrationBlocked"]);
  });

  it("carries the due date as the banner's reason", () => {
    const banners = scaleBanners(
      scaleStatus({
        isCalibrationDue: true,
        calibrationDueDate: "2026-11-01",
      }),
    );

    expect(banners[0]?.reason).toBe("2026-11-01");
  });

  it("raises both banners when the scale is down and past its calibration", () => {
    const banners = scaleBanners(
      scaleStatus({
        isAvailable: false,
        isCalibrationDue: true,
        calibrationDueDate: "2026-11-01",
      }),
    );

    expect(banners.map((one) => one.kind)).toEqual([
      "scaleUnavailable",
      "calibrationBlocked",
    ]);
  });
});

describe("the confirmation gate", () => {
  it("raises no banner when the confirmation may go ahead", () => {
    expect(confirmationBanners(gate())).toEqual([]);
  });

  it("raises the scale-unavailable banner when the scale is down", () => {
    const banners = confirmationBanners(
      gate({
        canConfirm: false,
        reasons: ["SCALE_UNAVAILABLE"],
        message: "The scale is not available.",
      }),
    );

    expect(banners.map((one) => one.kind)).toEqual(["scaleUnavailable"]);
  });

  it("raises the calibration banner when the scale is past its calibration", () => {
    const banners = confirmationBanners(
      gate({
        canConfirm: false,
        reasons: ["SCALE_OUT_OF_CALIBRATION"],
        message: "This scale is past its calibration date.",
      }),
    );

    expect(banners.map((one) => one.kind)).toEqual(["calibrationBlocked"]);
  });

  it("carries the gate's own message rather than one of its own", () => {
    const banners = confirmationBanners(
      gate({
        canConfirm: false,
        reasons: ["SCALE_OUT_OF_CALIBRATION"],
        message: "The scale is past its calibration date.",
      }),
    );

    expect(banners[0]?.reason).toBe("The scale is past its calibration date.");
  });

  it("raises a banner for every reason the gate names", () => {
    const banners = confirmationBanners(
      gate({
        canConfirm: false,
        reasons: [
          "READING_NOT_STABLE",
          "SCALE_UNAVAILABLE",
          "SCALE_OUT_OF_CALIBRATION",
        ],
        message: "Several things are wrong.",
      }),
    );

    // **Every reason is named, in the order the gate named them.** The gate reports all of them and
    // not only the first, so the operator sees the whole picture at once.
    expect(banners.map((one) => one.kind)).toEqual([
      "scaleUnavailable",
      "scaleUnavailable",
      "calibrationBlocked",
    ]);
  });

  it("raises no banner for a reading that is merely out of tolerance", () => {
    const banners = confirmationBanners(
      gate({
        canConfirm: false,
        reasons: ["READING_NOT_ACCEPTABLE"],
        message: "The weight is not within the tolerance.",
      }),
    );

    expect(banners).toEqual([]);
  });

  it("ignores a reason it does not know", () => {
    const banners = confirmationBanners(
      gate({
        canConfirm: false,
        reasons: ["SOMETHING_ELSE" as never],
        message: "Unknown.",
      }),
    );

    expect(banners).toEqual([]);
  });
});

describe("the write-back", () => {
  it("raises no banner when there is no write-back", () => {
    expect(writebackBanners(null)).toEqual([]);
  });

  it("raises no banner when the write-back is confirmed", () => {
    expect(writebackBanners(writeback({ state: "CONFIRMED" }))).toEqual([]);
  });

  it("raises the pending banner when the write-back is pending", () => {
    const banners = writebackBanners(writeback());

    expect(banners.map((one) => one.kind)).toEqual(["writebackPending"]);
    expect(banners[0]?.severity).toBe("pending");
  });

  it("carries the failure's own reason", () => {
    const banners = writebackBanners(
      writeback({ failureReason: "The OrgaTEX system did not answer." }),
    );

    expect(banners[0]?.reason).toBe("The OrgaTEX system did not answer.");
  });
});

describe("the print", () => {
  it("raises no banner when there is no print", () => {
    expect(printBanners(null)).toEqual([]);
  });

  it("raises no banner when the ticket printed", () => {
    expect(printBanners(print({ state: "PRINTED" }))).toEqual([]);
  });

  it("raises the printer banner when the print failed", () => {
    const banners = printBanners(print());

    expect(banners.map((one) => one.kind)).toEqual(["printerUnavailable"]);
    expect(banners[0]?.severity).toBe("advisory");
  });

  it("carries the printer's own reason", () => {
    const banners = printBanners(
      print({ failureReason: "The printer is not available." }),
    );

    expect(banners[0]?.reason).toBe("The printer is not available.");
  });
});

describe("the scanner", () => {
  it("raises no banner when the scanner is there", () => {
    expect(scannerBanner(false)).toEqual([]);
  });

  it("raises the scanner banner when the scanner is down", () => {
    const banners = scannerBanner(true);

    expect(banners.map((one) => one.kind)).toEqual(["scannerUnavailable"]);
    expect(banners[0]?.severity).toBe("advisory");
  });
});

describe("the recipe and the station", () => {
  it("raises the recipe banner when the recipe would not load", () => {
    const banners = recipeBanner("The outside system did not answer.");

    expect(banners.map((one) => one.kind)).toEqual(["recipeUnavailable"]);
    expect(banners[0]?.severity).toBe("blocking");
  });

  it("raises the station banner when the station could not be reached", () => {
    const banners = stationBanner();

    expect(banners.map((one) => one.kind)).toEqual(["stationUnavailable"]);
    expect(banners[0]?.severity).toBe("blocking");
  });
});

describe("a failure the station knows by name", () => {
  it("raises the scale banner for the scale's code", () => {
    const banners = failureBannerForCode(FAILURE_CODES.scaleUnavailable);

    expect(banners.map((one) => one.kind)).toEqual(["scaleUnavailable"]);
  });

  it("raises the printer banner for the printer's code", () => {
    const banners = failureBannerForCode(FAILURE_CODES.printerUnavailable);

    expect(banners.map((one) => one.kind)).toEqual(["printerUnavailable"]);
  });

  it("raises the printer banner for a printer that answered with rubbish", () => {
    const banners = failureBannerForCode(FAILURE_CODES.printerResponseInvalid);

    expect(banners.map((one) => one.kind)).toEqual(["printerUnavailable"]);
  });

  it("raises the outside-system banner for its code", () => {
    const banners = failureBannerForCode(FAILURE_CODES.orgatexUnavailable);

    expect(banners.map((one) => one.kind)).toEqual(["orgatexUnavailable"]);
  });

  it("raises the scanner banner for its code", () => {
    const banners = failureBannerForCode(FAILURE_CODES.scannerUnavailable);

    expect(banners.map((one) => one.kind)).toEqual(["scannerUnavailable"]);
  });

  it("falls back to the station banner for a code it does not know", () => {
    const banners = failureBannerForCode("SOMETHING_ELSE");

    expect(banners.map((one) => one.kind)).toEqual(["stationUnavailable"]);
  });

  it("falls back to the station banner for the API's own internal error", () => {
    const banners = failureBannerForCode(FAILURE_CODES.internalError);

    expect(banners.map((one) => one.kind)).toEqual(["stationUnavailable"]);
  });

  it("falls back to the station banner for an unreachable station", () => {
    const banners = failureBannerForCode(FAILURE_CODES.unreachable);

    expect(banners.map((one) => one.kind)).toEqual(["stationUnavailable"]);
  });

  it("carries the reason it was given", () => {
    const banners = failureBannerForCode(
      FAILURE_CODES.scaleUnavailable,
      "The scale did not answer.",
    );

    expect(banners[0]?.reason).toBe("The scale did not answer.");
  });
});

describe("the whole stack, composed", () => {
  it("shows every failure at once and hides none of them", () => {
    const stack = composeFailureBanners([
      scaleBanners(
        scaleStatus({
          isAvailable: false,
          isCalibrationDue: true,
          calibrationDueDate: "2026-11-01",
        }),
      ),
      confirmationBanners(
        gate({
          canConfirm: false,
          reasons: ["SCALE_UNAVAILABLE", "SCALE_OUT_OF_CALIBRATION"],
          message: "Several things are wrong.",
        }),
      ),
      writebackBanners(writeback()),
      printBanners(print()),
      scannerBanner(true),
    ]);

    const kinds = stack.map((one) => one.kind);
    expect(kinds).toContain("scaleUnavailable");
    expect(kinds).toContain("calibrationBlocked");
    expect(kinds).toContain("writebackPending");
    expect(kinds).toContain("printerUnavailable");
    expect(kinds).toContain("scannerUnavailable");
  });

  it("shows the blocking failures first", () => {
    const stack = composeFailureBanners([
      writebackBanners(writeback()),
      printBanners(print()),
      scaleBanners(scaleStatus({ isAvailable: false })),
    ]);

    expect(stack[0]?.kind).toBe("scaleUnavailable");
    expect(stack[stack.length - 1]?.kind).toBe("writebackPending");
  });

  it("shows one banner of each kind", () => {
    const stack = composeFailureBanners([
      scaleBanners(scaleStatus({ isAvailable: false })),
      confirmationBanners(
        gate({
          canConfirm: false,
          reasons: ["SCALE_UNAVAILABLE"],
          message: "The scale is not available.",
        }),
      ),
    ]);

    expect(stack.filter((one) => one.kind === "scaleUnavailable")).toHaveLength(
      1,
    );
  });

  it("shows nothing when nothing is wrong", () => {
    const stack = composeFailureBanners([
      scaleBanners(scaleStatus()),
      confirmationBanners(gate()),
      writebackBanners(null),
      printBanners(null),
      scannerBanner(false),
    ]);

    expect(stack).toEqual([]);
  });

  it("says the same thing about what is left for every banner of a kind", () => {
    const stack = composeFailureBanners([
      scaleBanners(scaleStatus({ isAvailable: false })),
      confirmationBanners(
        gate({
          canConfirm: false,
          reasons: ["SCALE_UNAVAILABLE"],
          message: "The scale is not available.",
        }),
      ),
    ]);

    for (const one of stack) {
      expect(one.stillWorking).toEqual(STILL_WORKING[one.kind]);
    }
  });

  it("declares what every kind leaves alone", () => {
    const kinds: BannerKind[] = [
      "scaleUnavailable",
      "calibrationBlocked",
      "orgatexUnavailable",
      "writebackPending",
      "printerUnavailable",
      "scannerUnavailable",
      "recipeUnavailable",
      "stationUnavailable",
    ];

    for (const kind of kinds) {
      expect(STILL_WORKING[kind]).toBeDefined();
    }
  });

  it("falls back to the station banner for a failure with no banner of its own", () => {
    const banners = genericFailureBanner("SOMETHING_ELSE");

    expect(banners.map((one) => one.kind)).toEqual(["stationUnavailable"]);
  });
});
