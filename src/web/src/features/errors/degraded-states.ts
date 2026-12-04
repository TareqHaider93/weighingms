import type {
  ConfirmationGate,
  PrintResult,
  ScaleStatus,
  WritebackResult,
} from "../../api/device-failures";
import { isConfirmationBlockReason } from "../../api/device-failures";
import {
  composeBanners,
  uniqueBanners,
  type BannerKind,
  type FailureBanner,
} from "./banner-model";

/**
 * The mapping from the API's answers to the banners the operator sees.
 *
 * **The UI decides no rule here.** Every function in this module reads an answer the API gave and
 * renders it: a scale the station says is unavailable becomes a banner, a gate the station says blocks
 * becomes a blocking banner, a write-back the station says is pending becomes a pending banner. Nothing
 * is inferred that the API did not say.
 *
 * **Where the API's answer is a code rather than a state, the code is read.** The API's error body
 * carries a machine-readable code, and the codes are the API's own vocabulary — `SCALE_UNAVAILABLE`,
 * `PRINTER_UNAVAILABLE`, `ORGTEX_UNAVAILABLE`, `SCANNER_UNAVAILABLE`. An unrecognised code and a `500`
 * fall back to the same "the station could not complete this" banner, because the UI does not know what
 * went wrong and must not pretend to.
 */

/** The failure codes the station reads by name. */
export const FAILURE_CODES = {
  scaleUnavailable: "SCALE_UNAVAILABLE",
  scaleResponseInvalid: "SCALE_RESPONSE_INVALID",
  printerUnavailable: "PRINTER_UNAVAILABLE",
  printerResponseInvalid: "PRINTER_RESPONSE_INVALID",
  orgatexUnavailable: "ORGTEX_UNAVAILABLE",
  orgatexResponseInvalid: "ORGTEX_RESPONSE_INVALID",
  scannerUnavailable: "SCANNER_UNAVAILABLE",
  scannerResponseInvalid: "SCANNER_RESPONSE_INVALID",
  scanCodeUnknown: "SCAN_CODE_UNKNOWN",
  writebackNotPending: "WRITEBACK_NOT_PENDING",
  printJobNotFound: "PRINT_JOB_NOT_FOUND",
  internalError: "INTERNAL_ERROR",
  unreachable: "STATION_UNREACHABLE",
} as const;

/**
 * What a banner says about the work that is still possible.
 *
 * Each kind declares what it stops and what it leaves alone, and the degraded panel is built from
 * these lists. **The panel is therefore derived from the banners**, so it cannot drift away from them:
 * a test can assert that the two agree.
 */
export const STILL_WORKING: Readonly<Record<BannerKind, readonly string[]>> = {
  scaleUnavailable: ["queue", "scanner", "printer"],
  calibrationBlocked: ["weighing", "queue", "scanner", "printer"],
  orgatexUnavailable: ["weighing", "queue", "scanner", "printer"],
  writebackPending: ["weighing", "queue", "scanner", "printer"],
  printerUnavailable: ["weighing", "queue", "scanner", "orgatex"],
  scannerUnavailable: ["queue", "weighing", "printer", "orgatex"],
  recipeUnavailable: ["queue", "scanner", "printer"],
  stationUnavailable: [],
};

/**
 * Builds a banner.
 *
 * The `stillWorking` list comes from the kind's own table, so every banner of a kind says the same
 * thing about what is left.
 */
function banner(kind: BannerKind, reason?: string): FailureBanner {
  return {
    kind,
    severity: "blocking",
    stillWorking: STILL_WORKING[kind],
    ...(reason === undefined ? {} : { reason }),
  };
}

/**
 * The banners for a scale's status.
 *
 * **The status route is what tells the UI that the scale is gone.** The route answers even for a scale
 * that is not connected — that is how the station learns a scale is down — so this is the read the UI
 * makes rather than a failed call.
 *
 * The scale being unavailable and the scale being past its calibration are **two different facts** and
 * they get **two different banners**. A screen that showed only the first would tell the operator the
 * scale is back once it reconnects, and the calibration would still block the confirmation.
 */
export function scaleBanners(
  status: ScaleStatus | null,
): readonly FailureBanner[] {
  if (status === null) {
    return [];
  }

  const banners: FailureBanner[] = [];

  if (!status.isAvailable) {
    banners.push(banner("scaleUnavailable"));
  }

  if (status.isCalibrationDue) {
    banners.push(
      banner(
        "calibrationBlocked",
        status.calibrationDueDate === null
          ? undefined
          : status.calibrationDueDate,
      ),
    );
  }

  return banners;
}

/**
 * The banners for a confirmation gate.
 *
 * **The gate is the API's rule and the UI shows its reasons.** The gate names every reason the
 * confirmation may not go ahead, and each reason becomes its own banner — so an operator who is blocked
 * by an unstable reading *and* a scale that is past its calibration sees both, not just the first.
 *
 * The reason's own message is carried as the banner's reason. **The UI does not re-word it.** The same
 * rule bolt 021 applied to a batch's refusal reason: two wordings of one fact drift apart, and the
 * operator would be shown a message the server did not send.
 */
export function confirmationBanners(
  gate: ConfirmationGate | null,
): readonly FailureBanner[] {
  if (gate === null) {
    return [];
  }

  const banners: FailureBanner[] = [];

  for (const reason of gate.reasons) {
    if (!isConfirmationBlockReason(reason)) {
      continue;
    }
    switch (reason) {
      case "SCALE_UNAVAILABLE":
        banners.push(banner("scaleUnavailable", gate.message));
        break;
      case "SCALE_OUT_OF_CALIBRATION":
        banners.push(banner("calibrationBlocked", gate.message));
        break;
      case "READING_NOT_STABLE":
        banners.push({
          kind: "scaleUnavailable",
          severity: "advisory",
          stillWorking: STILL_WORKING.scaleUnavailable,
          reason: gate.message,
        });
        break;
      case "READING_NOT_ACCEPTABLE":
        // The weight is out of the tolerance. That is the weighing screen's own status line, not a
        // banner about a device: nothing is down, and the operator is not blocked by anything other
        // than the weight itself.
        break;
      default:
        break;
    }
  }

  return banners;
}

/**
 * The banners for a write-back.
 *
 * **A pending write-back is not a failure.** The API answers `200` with `state: "PENDING"`: the request
 * was valid, the weighing happened, and the posting is waiting for the outside system. The banner is
 * `pending` rather than `blocking` for the same reason — the batch is weighed and the operator can carry
 * on working.
 */
export function writebackBanners(
  result: WritebackResult | null,
): readonly FailureBanner[] {
  if (result === null || result.state !== "PENDING") {
    return [];
  }

  return [
    {
      kind: "writebackPending",
      severity: "pending",
      stillWorking: STILL_WORKING.writebackPending,
      ...(result.failureReason === undefined
        ? {}
        : { reason: result.failureReason }),
    },
  ];
}

/**
 * The banners for a print.
 *
 * **A failed print is not a failure of the batch.** The API answers `200` with `state: "FAILED"`: the
 * ticket did not print, but the weighing did, and the batch stays weighed. The banner is `advisory` and
 * it carries the printer's own reason.
 */
export function printBanners(
  result: PrintResult | null,
): readonly FailureBanner[] {
  if (result === null || result.state !== "FAILED") {
    return [];
  }

  return [
    {
      kind: "printerUnavailable",
      severity: "advisory",
      stillWorking: STILL_WORKING.printerUnavailable,
      ...(result.failureReason === undefined
        ? {}
        : { reason: result.failureReason }),
    },
  ];
}

/**
 * The banners for the scanner.
 *
 * **The scanner being down is advisory.** The operator can type the badge number and can touch the rows
 * of the queue, so nothing stops the work.
 */
export function scannerBanner(isDown: boolean): readonly FailureBanner[] {
  if (!isDown) {
    return [];
  }
  return [
    {
      kind: "scannerUnavailable",
      severity: "advisory",
      stillWorking: STILL_WORKING.scannerUnavailable,
    },
  ];
}

/**
 * The banner for a recipe that would not load.
 *
 * **A refusal of the batch is not this banner.** A batch that may not be started is refused with
 * `409` and the reason the API gives, and the queue screen already shows that reason on the row. This
 * banner is for the case the queue screen does not cover: the station or the outside system could not
 * be reached, so the recipe did not load at all.
 */
export function recipeBanner(reason?: string): readonly FailureBanner[] {
  return [
    {
      kind: "recipeUnavailable",
      severity: "blocking",
      stillWorking: STILL_WORKING.recipeUnavailable,
      ...(reason === undefined ? {} : { reason }),
    },
  ];
}

/**
 * The banner for a station that could not be reached.
 *
 * **The station's 500 falls back to this**, together with any code the UI does not know. The UI does
 * not know what went wrong — the API's error handler deliberately keeps the internal detail in the log —
 * so the banner says what it does know: the station could not complete this.
 */
export function stationBanner(reason?: string): readonly FailureBanner[] {
  return [
    {
      kind: "stationUnavailable",
      severity: "blocking",
      stillWorking: STILL_WORKING.stationUnavailable,
      ...(reason === undefined ? {} : { reason }),
    },
  ];
}

/**
 * The banner for a failure the UI has no specific banner for.
 *
 * **An unrecognised code and a `500` land here**, and so does a `502` — a device that answered with
 * something unusable. All three are "the station could not complete this", because the UI genuinely does
 * not know more.
 */
export function genericFailureBanner(code: string): readonly FailureBanner[] {
  return stationBanner(code);
}

/**
 * The banner for a failure the UI knows by name.
 *
 * The codes are the API's own, and each one names the device that is down. The banner's severity comes
 * from the kind's table, so the scale's banner is blocking and the printer's is advisory.
 */
export function failureBannerForCode(
  code: string,
  reason?: string,
): readonly FailureBanner[] {
  switch (code) {
    case FAILURE_CODES.scaleUnavailable:
      return [banner("scaleUnavailable", reason)];
    case FAILURE_CODES.printerUnavailable:
    case FAILURE_CODES.printerResponseInvalid:
      return [
        {
          kind: "printerUnavailable",
          severity: "advisory",
          stillWorking: STILL_WORKING.printerUnavailable,
          ...(reason === undefined ? {} : { reason }),
        },
      ];
    case FAILURE_CODES.orgatexUnavailable:
    case FAILURE_CODES.orgatexResponseInvalid:
      return [
        {
          kind: "orgatexUnavailable",
          severity: "advisory",
          stillWorking: STILL_WORKING.orgatexUnavailable,
          ...(reason === undefined ? {} : { reason }),
        },
      ];
    case FAILURE_CODES.scannerUnavailable:
    case FAILURE_CODES.scannerResponseInvalid:
    case FAILURE_CODES.scanCodeUnknown:
      return [
        {
          kind: "scannerUnavailable",
          severity: "advisory",
          stillWorking: STILL_WORKING.scannerUnavailable,
          ...(reason === undefined ? {} : { reason }),
        },
      ];
    default:
      return genericFailureBanner(code);
  }
}

/**
 * The whole stack, composed.
 *
 * **This is the function the edge case is proved by.** Several sources report failures at the same
 * time — the scale's status, the confirmation gate, the write-back, the print, the scanner — and this
 * function puts them together: every banner is kept, the same kind is shown once, and the order is by
 * severity and then by kind.
 *
 * **Nothing is dropped and nothing is merged**, which is the whole of "all are shown, none hides
 * another".
 */
export function composeFailureBanners(
  sources: readonly (readonly FailureBanner[])[],
): readonly FailureBanner[] {
  const all = sources.flat();
  return composeBanners(uniqueBanners(all));
}
