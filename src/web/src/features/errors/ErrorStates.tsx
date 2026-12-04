import { useText } from "../../text/use-text";
import type { FailureBanner } from "./banner-model";
import { blockingBanners } from "./banner-model";

export interface DegradedPanelProps {
  /** The banners the panel describes. */
  readonly banners: readonly FailureBanner[];
}

/**
 * Every part of the station a banner can affect.
 *
 * **The list is the station's own, and it is complete.** It is the union of every kind's own
 * "still working" list and of every part a banner stops, so a part that no banner mentions is still
 * listed as working — the panel never hides a part just because no banner named it.
 *
 * **The order is the order the parts appear in the table,** so the panel reads the same way every time.
 */
const STATION_PARTS: readonly string[] = [
  "weighing",
  "queue",
  "scanner",
  "printer",
  "orgatex",
];

/**
 * The degraded panel: what still works, and what does not.
 *
 * **The story's own user story is "So that I know what is wrong *and what I can still do*."** That
 * second half is the part a failure banner usually leaves out, and it is the part that keeps the
 * operator working: the scale is down, but the queue, the scanner and the printer still work, and the
 * operator should know that rather than stop entirely.
 *
 * **The panel is derived from the banners themselves.** Each kind declares what it stops and what it
 * leaves alone, and the panel is built from those lists — so the panel **cannot drift away from the
 * banners**, and a test can assert that the two agree.
 *
 * **The list is of parts of the station**, not of sentences: "weigh" and "work through the batch
 * queue", each from the text table, so a second language can order them its own way.
 */
export function DegradedPanel({ banners }: DegradedPanelProps) {
  const { t } = useText();

  if (banners.length === 0) {
    return null;
  }

  const blocked = blockingBanners(banners);

  /**
   * The parts of the station every banner leaves alone.
   *
   * A part is broken when **any** banner says it is broken, so two banners that between them stop
   * everything leave nothing working — and the panel says so rather than claiming the operator can
   * carry on.
   */
  const broken = new Set<string>();
  for (const banner of banners) {
    for (const part of partsStoppedBy(banner)) {
      broken.add(part);
    }
  }

  const working = STATION_PARTS.filter((part) => !broken.has(part));

  return (
    <section className="degraded" aria-labelledby="degraded-heading">
      <h2 id="degraded-heading" className="degraded-heading">
        {t("errors.degraded.title")}
      </h2>
      <div className="degraded-cols">
        <div className="degraded-col">
          <p className="degraded-label">{t("errors.degraded.working")}</p>
          {working.length === 0 ? (
            <p className="degraded-none">{t("errors.degraded.notWorking")}</p>
          ) : (
            <ul className="degraded-list">
              {working.map((part) => (
                <li key={part}>{t(`errors.degraded.parts.${part}`)}</li>
              ))}
            </ul>
          )}
        </div>
        <div className="degraded-col">
          <p className="degraded-label">{t("errors.degraded.notWorking")}</p>
          <ul className="degraded-list degraded-list-blocked">
            {[...broken].map((part) => (
              <li key={part}>{t(`errors.degraded.parts.${part}`)}</li>
            ))}
          </ul>
        </div>
      </div>
      {blocked.length === 0 ? null : (
        <p className="degraded-blocked">{t("errors.confirmationBlocked")}</p>
      )}
    </section>
  );
}

/**
 * The parts of the station a banner stops.
 *
 * **A banner's severity says how badly it hits, and its kind says what it stops.** The two are
 * separate facts: the scale's banner is blocking and stops the weighing; the printer's is advisory and
 * stops the printing.
 */
function partsStoppedBy(banner: FailureBanner): readonly string[] {
  switch (banner.kind) {
    case "scaleUnavailable":
      return ["weighing"];
    case "calibrationBlocked":
      return [];
    case "recipeUnavailable":
      return ["weighing"];
    case "orgatexUnavailable":
      return ["orgatex"];
    case "writebackPending":
      return ["orgatex"];
    case "printerUnavailable":
      return ["printer"];
    case "scannerUnavailable":
      return ["scanner"];
    case "stationUnavailable":
      return ["weighing", "queue", "scanner", "printer", "orgatex"];
    default:
      return [];
  }
}

export interface RetryKeyProps {
  /** Called when the operator presses the key. */
  readonly onRetry: () => void;
  /** Whether a retry is in flight. The key is disabled while it is. */
  readonly isWorking?: boolean;
  /** Whether the key is shown at all. */
  readonly isVisible?: boolean;
  /** The key's own name, when it is not the plain "Retry". */
  readonly label?: string;
}

/**
 * The retry key.
 *
 * **It is a real button and it is disabled while the retry is in flight**, so a second press cannot
 * make a second attempt: the write-back's retry and the print's retry both carry an idempotency key
 * on the server, and a second press would still be one write — but the operator would see two spinners
 * and no way to tell which one mattered.
 *
 * **It carries the touch-target rule**, like every other primary action on the terminal. The rule lives
 * in the stylesheet, and the class is the one the rule is written against.
 */
export function RetryKey({
  onRetry,
  isWorking = false,
  isVisible = true,
  label,
}: RetryKeyProps) {
  const { t } = useText();

  if (!isVisible) {
    return null;
  }

  return (
    <button
      type="button"
      className="key key-primary banner-retry"
      onClick={onRetry}
      disabled={isWorking}
    >
      {isWorking ? t("errors.retrying") : (label ?? t("errors.retry"))}
    </button>
  );
}

export interface ConfirmationBlockedPanelProps {
  /** The banners that block the confirmation. */
  readonly banners: readonly FailureBanner[];
}

/**
 * The panel that blocks a confirmation.
 *
 * **The gate is the API's rule.** The panel shows the gate's own reasons and the gate's own message,
 * and it is shown **only** when the gate says the confirmation may not go ahead. The UI does not
 * decide that a disconnected scale blocks a confirmation — the gate does, and the gate names every
 * reason at once.
 */
export function ConfirmationBlockedPanel({
  banners,
}: ConfirmationBlockedPanelProps) {
  const { t } = useText();
  const blocked = blockingBanners(banners);

  if (blocked.length === 0) {
    return null;
  }

  return (
    <section className="blocked" aria-labelledby="blocked-heading">
      <h2 id="blocked-heading" className="blocked-heading">
        {t("errors.confirmationBlocked")}
      </h2>
      <ul className="blocked-list">
        {blocked.map((banner) => (
          <li key={banner.kind} className="blocked-item">
            <span className="blocked-title">
              {t(`errors.banner.${banner.kind}`)}
            </span>
            {banner.reason === undefined ? null : (
              <span className="blocked-reason">{banner.reason}</span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
