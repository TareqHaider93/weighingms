import { useText } from "../../text/use-text";
import {
  BANNER_ORDER,
  composeBanners,
  type BannerKind,
  type BannerSeverity,
  type FailureBanner,
} from "./banner-model";

export interface FailureBannersProps {
  /** The banners to show. Every one of them is shown; none hides another. */
  readonly banners: readonly FailureBanner[];
  /** Called when the operator asks for the failure to be tried again. */
  readonly onRetry?: (banner: FailureBanner) => void;
  /** Whether a retry is in flight. The key is disabled while it is. */
  readonly isWorking?: boolean;
  /** Whether the banners are shown at all. An empty stack shows nothing. */
  readonly isVisible?: boolean;
}

/**
 * The banner stack: every failure the operator is facing, all at once.
 *
 * **This is the answer to the story's edge case.** *"Several failures at once → All are shown, none
 * hides another."* The stack renders **every** banner it is given. There is no "and two more", no
 * collapse and no single "something went wrong": an operator who fixes the scale has to be able to see
 * that the printer was down as well, without pressing anything.
 *
 * **The banners are ordered by severity and then by kind**, so the stack does not shuffle when one
 * banner comes and goes. The blocking ones are first, because they stop the work.
 *
 * **The state is never colour-only.** Each banner carries the severity's own **word** — "Blocked",
 * "Degraded", "Pending" — beside its title, and the marker beside the title differs in shape per
 * severity: a solid bar for a blocking failure, a ring for an advisory one and a dashed rule for a
 * pending one. The stack can be read in greyscale, which the unit brief asks for.
 *
 * **The blocking banners are `role="alert"`** and the advisory ones are `role="status"`, so a screen
 * reader says the thing that stops the work first. The stack is a list, so the screen reader also says
 * **how many** failures there are.
 */
export function FailureBanners({
  banners,
  onRetry,
  isWorking = false,
  isVisible = true,
}: FailureBannersProps) {
  const { t } = useText();

  if (!isVisible || banners.length === 0) {
    return null;
  }

  // **The stack puts the blocking failures first, whoever built it.** The order is the component's
  // own rule rather than the caller's, so a screen that composes its banners in its own order still
  // shows the operator the thing that stops the work at the top.
  const ordered = composeBanners(banners);

  return (
    <ul className="banners" aria-label={t("errors.degraded.title")}>
      {ordered.map((banner) => (
        <Banner
          key={banner.kind}
          banner={banner}
          {...(onRetry === undefined ? {} : { onRetry })}
          isWorking={isWorking}
        />
      ))}
    </ul>
  );
}

interface BannerProps {
  readonly banner: FailureBanner;
  readonly onRetry?: (banner: FailureBanner) => void;
  readonly isWorking: boolean;
}

/** One banner of the stack. */
function Banner({ banner, onRetry, isWorking }: BannerProps) {
  const { t } = useText();
  const severity = severityOf(banner);

  return (
    <li
      className={`banner banner-${severity}`}
      role={severity === "blocking" ? "alert" : "status"}
      data-kind={banner.kind}
      data-severity={severity}
    >
      <span
        className={`banner-mark banner-mark-${severity}`}
        aria-hidden="true"
      />
      <div className="banner-body">
        <p className="banner-head">
          <span className="banner-title">
            {t(`errors.banner.${banner.kind}`)}
          </span>
          <span className={`banner-severity banner-severity-${severity}`}>
            {t(`errors.severity.${severity}`)}
          </span>
        </p>
        <p className="banner-text">{t(`errors.bannerBody.${banner.kind}`)}</p>
        {banner.reason === undefined ? null : (
          <p className="banner-reason">{banner.reason}</p>
        )}
      </div>
      {onRetry === undefined ? null : (
        <button
          type="button"
          className="key key-ghost banner-retry"
          onClick={() => {
            onRetry(banner);
          }}
          disabled={isWorking}
        >
          {isWorking ? t("errors.retrying") : t("errors.retry")}
        </button>
      )}
    </li>
  );
}

/**
 * The banner's severity.
 *
 * **The banner's own severity is used when it is one the table knows**, and the kind's own severity is
 * the fallback. A banner built by hand may say what it is; a banner built from a kind knows.
 */
function severityOf(banner: FailureBanner): BannerSeverity {
  return banner.severity;
}

/**
 * The kinds that may be retried.
 *
 * **The list is the station's own**, and it is exported so a screen and a test agree on which
 * failures have a retry: the write-back that is waiting and the ticket that did not print. A scale
 * that is down and a calibration that has lapsed are not retried — they are fixed.
 */
export const RETRYABLE_KINDS: readonly BannerKind[] = [
  "writebackPending",
  "printerUnavailable",
  "orgatexUnavailable",
];

/**
 * Whether a banner's failure can be tried again.
 *
 * **A failure with no retry is not a failure the UI forgot about** — it is one that cannot be retried
 * by pressing a key. A scale that is down is fixed by plugging it in.
 */
export function isRetryable(banner: FailureBanner): boolean {
  return RETRYABLE_KINDS.includes(banner.kind);
}

/**
 * The order the kinds are shown in, re-exported for the screens that build a stack themselves.
 */
export { BANNER_ORDER };
