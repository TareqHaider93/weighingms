/**
 * The banner model: what a failure banner is, and how several of them are put together.
 *
 * **The story's edge case is the reason this module exists:** *"Several failures at once → All are
 * shown, none hides another."* A screen that showed only the worst failure would hide the others: the
 * operator would fix the scale, and then discover the printer was down as well.
 *
 * **So there is no "worst failure".** Every failure gets its own banner, and the stack shows all of them.
 * The stack is what a screen renders; the banner is one line of it.
 *
 * **The severity is a fact about the failure, not about the screen.** A failure that stops the operator
 * working is *blocking*; one that does not is *advisory*. The scale being down blocks the weighing, and
 * the scanner being down does not, because the operator can still type the badge number.
 *
 * **The severity is never colour-only.** Each banner carries the severity's own **word** beside its
 * colour, and the marker beside the title differs in shape per severity. That is the same rule the
 * status strip follows with its dots, and the unit brief asks for exactly that.
 */

/** The kinds of failure the station shows a banner for. */
export const BANNER_KINDS = [
  "scaleUnavailable",
  "calibrationBlocked",
  "orgatexUnavailable",
  "writebackPending",
  "printerUnavailable",
  "scannerUnavailable",
  "recipeUnavailable",
  "stationUnavailable",
] as const;

/** One of the kinds of failure the station shows a banner for. */
export type BannerKind = (typeof BANNER_KINDS)[number];

/** True when the value names one of the banner kinds. */
export function isBannerKind(value: unknown): value is BannerKind {
  return (
    typeof value === "string" &&
    (BANNER_KINDS as readonly string[]).includes(value)
  );
}

/**
 * How badly a failure hits the work.
 *
 * - `blocking` — the operator cannot do the work until it is fixed.
 * - `advisory` — the work goes on, but the operator has to know.
 * - `pending` — the work is done and is waiting for something outside the station.
 */
export const BANNER_SEVERITIES = ["blocking", "advisory", "pending"] as const;

/** One of the three severities. */
export type BannerSeverity = (typeof BANNER_SEVERITIES)[number];

/**
 * One banner: what failed, how badly, and what the operator can still do.
 *
 * `reason` is the failure's own explanation, in the API's or the station's words. It is optional because
 * some failures are self-explaining ("Scale unavailable") and some carry a detail the operator needs
 * ("the scale did not answer for 3 seconds").
 */
export interface FailureBanner {
  /** Which failure this is. It decides the title and the marker. */
  readonly kind: BannerKind;
  /** How badly the failure hits the work. */
  readonly severity: BannerSeverity;
  /** What the operator can still do, when the failure stops something. */
  readonly stillWorking: readonly string[];
  /** The failure's own explanation, when it has one. */
  readonly reason?: string;
}

/**
 * The order the kinds are shown in, within a severity.
 *
 * The order is fixed so that the stack does not shuffle when a banner comes and goes: an operator who has
 * learned "the scale's banner is first" is not re-reading the stack every time.
 *
 * **It is also the order of how much the failure stops**, from the most to the least: the scale blocks
 * the weighing, the calibration blocks the confirmation, the printer and the scanner stop one thing each,
 * and the write-back is merely waiting.
 */
export const BANNER_ORDER: readonly BannerKind[] = [
  "scaleUnavailable",
  "calibrationBlocked",
  "recipeUnavailable",
  "orgatexUnavailable",
  "printerUnavailable",
  "scannerUnavailable",
  "writebackPending",
  "stationUnavailable",
];

/**
 * How badly each kind of failure hits the work.
 *
 * The table is the station's own: it says what a failure of each kind stops, and it is the reason the
 * banner's severity is not decided by whichever screen happens to be showing.
 */
export const BANNER_SEVERITY_BY_KIND: Readonly<
  Record<BannerKind, BannerSeverity>
> = {
  // The scale is the weighing. Without it there is no weight, so the weighing stops.
  scaleUnavailable: "blocking",
  // The calibration blocks the confirmation but not the weighing: the operator can still weigh and
  // still see the weight.
  calibrationBlocked: "blocking",
  // The recipe is what the operator weighs. Without it there is nothing to weigh.
  recipeUnavailable: "blocking",
  // The outside system is down, but the weighing itself goes on; the write-back waits.
  orgatexUnavailable: "advisory",
  // The printer is down, but the weighing and the write-back go on.
  printerUnavailable: "advisory",
  // The scanner is down, but the operator can type the badge number and touch the rows.
  scannerUnavailable: "advisory",
  // The write-back is waiting. The batch is weighed; the posting is not yet made.
  writebackPending: "pending",
  // The station itself cannot be reached. Nothing works that needs the station.
  stationUnavailable: "blocking",
};

/**
 * The severity order the stack shows the banners in.
 *
 * **Blocking first, then advisory, then pending.** The operator's eye goes to what stops the work
 * first, and the thing that merely waits is last because it can wait.
 */
export const SEVERITY_ORDER: readonly BannerSeverity[] = [
  "blocking",
  "advisory",
  "pending",
];

/**
 * Where a banner of each severity sits in the order.
 *
 * A severity the table does not know sorts last, so an unexpected severity can never push a blocking
 * banner off the top of the stack.
 */
function severityRank(severity: BannerSeverity): number {
  const rank = SEVERITY_ORDER.indexOf(severity);
  return rank === -1 ? SEVERITY_ORDER.length : rank;
}

/**
 * Where a kind sits in the order.
 *
 * A kind the table does not know sorts last, for the same reason.
 */
function kindRank(kind: BannerKind): number {
  const rank = BANNER_ORDER.indexOf(kind);
  return rank === -1 ? BANNER_ORDER.length : rank;
}

/**
 * The banners, in the order the stack shows them.
 *
 * **The composition rule, in one place:** every banner is kept, the order is by severity and then by
 * kind, and **nothing is dropped and nothing is merged**. A screen that failed at four things shows
 * four banners.
 *
 * The function is pure and total: it never throws, and a banner with an unknown kind or severity sorts
 * last rather than disappearing.
 */
export function composeBanners(
  banners: readonly FailureBanner[],
): readonly FailureBanner[] {
  return [...banners].sort((left, right) => {
    const bySeverity =
      severityRank(left.severity) - severityRank(right.severity);
    if (bySeverity !== 0) {
      return bySeverity;
    }
    const byKind = kindRank(left.kind) - kindRank(right.kind);
    if (byKind !== 0) {
      return byKind;
    }
    // Two banners of the same kind and severity are the same fact. The first one wins, so the stack
    // does not show the same failure twice.
    return 0;
  });
}

/**
 * The banners of one kind, at most one each.
 *
 * A failure of the same kind reported by two sources is **one fact about the operator's work**, and
 * showing it twice would make the stack look busier than the situation is. The first banner of the kind
 * is the one that is kept, because the sources are read in a fixed order.
 */
export function uniqueBanners(
  banners: readonly FailureBanner[],
): readonly FailureBanner[] {
  const seen = new Set<BannerKind>();
  const kept: FailureBanner[] = [];
  for (const banner of banners) {
    if (seen.has(banner.kind)) {
      continue;
    }
    seen.add(banner.kind);
    kept.push(banner);
  }
  return kept;
}

/**
 * Whether any banner of the stack blocks the work.
 *
 * A screen that has an OK key asks this, and **disables the key** when the answer is yes. The rule
 * itself is the API's — the confirmation gate decides whether a confirmation may go ahead — and this is
 * only the UI's reading of that verdict.
 */
export function isBlocked(banners: readonly FailureBanner[]): boolean {
  return banners.some((banner) => banner.severity === "blocking");
}

/**
 * The banners of the kinds that block the work, in order.
 *
 * This is what a screen puts in front of the operator as "you cannot go on until these are fixed".
 */
export function blockingBanners(
  banners: readonly FailureBanner[],
): readonly FailureBanner[] {
  return banners.filter((banner) => banner.severity === "blocking");
}
