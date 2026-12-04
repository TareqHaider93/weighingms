import { useState } from "react";

import { useText } from "../../text/use-text";
import { composeFailureBanners } from "./degraded-states";
import {
  confirmationBanners,
  printBanners,
  scaleBanners,
  scannerBanner,
  writebackBanners,
} from "./degraded-states";
import { DegradedPanel, RetryKey } from "./ErrorStates";
import { FailureBanners } from "./FailureBanners";
import type { BannerKind } from "./banner-model";

/**
 * The development screen that puts every banner up at once.
 *
 * **It exists so the composition and the layout can be seen without unplugging a scale.** A failure
 * state that is only ever seen when something is genuinely broken is a failure state that is never
 * looked at, and the story's edge case — several failures at once — is exactly the case that is
 * hardest to arrange on purpose.
 *
 * **It carries no data of its own.** Every banner it shows is built by the same pure functions the
 * real screens use, from answers shaped like the API's. There is no fixture of batch data and no
 * weighing state here: the screen is a **layout** of the failure states, not a simulation of the work.
 *
 * **It is not in the app's route table.** The shipped terminal has three screens and none of them is
 * this one; it is a development aid, reached by whoever is working on the UI.
 */
export function ErrorStateDemo() {
  const { t } = useText();
  const [isWorking, setIsWorking] = useState(false);

  const banners = composeFailureBanners([
    scaleBanners({
      scaleId: "precision",
      isConnected: false,
      calibrationDueDate: "2026-11-01",
      isCalibrationDue: true,
      isAvailable: false,
      isStable: false,
    }),
    confirmationBanners({
      scaleId: "precision",
      canConfirm: false,
      reasons: ["SCALE_UNAVAILABLE", "SCALE_OUT_OF_CALIBRATION"],
      message: "The scale is not available.",
    }),
    writebackBanners({
      batchId: "B-24187",
      state: "PENDING",
      confirmedAt: null,
      idempotencyKey: "digest",
      failureReason: "The OrgaTEX system did not answer.",
    }),
    printBanners({
      batchId: "B-24187",
      state: "FAILED",
      idempotencyKey: "digest",
      isReprint: false,
      failureReason: "The printer is not available.",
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
    }),
    scannerBanner(true),
  ]);

  const retry = (): void => {
    setIsWorking(true);
    setIsWorking(false);
  };

  return (
    <section className="queue" aria-labelledby="demo-heading">
      <h1 id="demo-heading" className="queue-title">
        {t("errors.degraded.title")}
      </h1>

      <FailureBanners
        banners={banners}
        onRetry={() => {
          retry();
        }}
        isWorking={isWorking}
      />

      <DegradedPanel banners={banners} />

      <div className="queue-actions">
        <RetryKey
          onRetry={() => {
            retry();
          }}
          isWorking={isWorking}
        />
      </div>
    </section>
  );
}

/** The kinds the demo shows, in the order the stack shows them. */
export const DEMO_KINDS: readonly BannerKind[] = [
  "scaleUnavailable",
  "calibrationBlocked",
  "writebackPending",
  "printerUnavailable",
  "scannerUnavailable",
];
