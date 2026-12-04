import { describe, expect, it } from "vitest";

import {
  BANNER_KINDS,
  BANNER_ORDER,
  BANNER_SEVERITIES,
  BANNER_SEVERITY_BY_KIND,
  SEVERITY_ORDER,
  blockingBanners,
  composeBanners,
  isBannerKind,
  isBlocked,
  uniqueBanners,
  type FailureBanner,
} from "./banner-model";

/**
 * The banner model's own rules.
 *
 * **The edge case these tests exist for is "several failures at once".** The rule is that the stack
 * keeps every failure, so the tests below check the three things that could break it: a failure being
 * dropped, a failure being hidden behind another, and the stack shuffling when a banner comes and goes.
 */

function banner(
  kind: FailureBanner["kind"],
  severity: FailureBanner["severity"] = "blocking",
): FailureBanner {
  return { kind, severity, stillWorking: [] };
}

describe("the banner kinds", () => {
  it("names every failure the station shows a banner for", () => {
    expect(BANNER_KINDS).toEqual([
      "scaleUnavailable",
      "calibrationBlocked",
      "orgatexUnavailable",
      "writebackPending",
      "printerUnavailable",
      "scannerUnavailable",
      "recipeUnavailable",
      "stationUnavailable",
    ]);
  });

  it("knows the severity of every kind", () => {
    for (const kind of BANNER_KINDS) {
      expect(BANNER_SEVERITIES).toContain(BANNER_SEVERITY_BY_KIND[kind]);
    }
  });

  it("says which kind is which", () => {
    expect(isBannerKind("scaleUnavailable")).toBe(true);
    expect(isBannerKind("somethingElse")).toBe(false);
    expect(isBannerKind(42)).toBe(false);
    expect(isBannerKind(null)).toBe(false);
  });

  it("orders every kind it knows", () => {
    for (const kind of BANNER_KINDS) {
      expect(BANNER_ORDER).toContain(kind);
    }
  });
});

describe("composing banners", () => {
  it("keeps every banner it is given", () => {
    const banners = [
      banner("scaleUnavailable"),
      banner("printerUnavailable", "advisory"),
      banner("writebackPending", "pending"),
    ];

    expect(composeBanners(banners)).toHaveLength(3);
  });

  it("puts the blocking ones first", () => {
    const banners = [
      banner("writebackPending", "pending"),
      banner("printerUnavailable", "advisory"),
      banner("scaleUnavailable", "blocking"),
    ];

    expect(composeBanners(banners).map((one) => one.kind)).toEqual([
      "scaleUnavailable",
      "printerUnavailable",
      "writebackPending",
    ]);
  });

  it("orders by severity and then by kind", () => {
    const banners = [
      banner("writebackPending", "pending"),
      banner("scannerUnavailable", "advisory"),
      banner("printerUnavailable", "advisory"),
      banner("scaleUnavailable", "blocking"),
    ];

    expect(composeBanners(banners).map((one) => one.kind)).toEqual([
      "scaleUnavailable",
      "printerUnavailable",
      "scannerUnavailable",
      "writebackPending",
    ]);
  });

  it("orders the severities blocking, advisory, pending", () => {
    expect(SEVERITY_ORDER).toEqual(["blocking", "advisory", "pending"]);
  });

  it("does not shuffle when a banner comes and goes", () => {
    const before = [
      banner("scaleUnavailable"),
      banner("printerUnavailable", "advisory"),
      banner("writebackPending", "pending"),
    ];
    const after = [
      banner("scaleUnavailable"),
      banner("writebackPending", "pending"),
    ];

    const composedBefore = composeBanners(before).map((one) => one.kind);
    const composedAfter = composeBanners(after).map((one) => one.kind);

    // The banner that went away takes its place out of the order and leaves the rest where they were.
    expect(composedAfter).toEqual([composedBefore[0], composedBefore[2]]);
  });

  it("does not change the banners it was given", () => {
    const banners = [
      banner("printerUnavailable", "advisory"),
      banner("scaleUnavailable"),
    ];

    composeBanners(banners);

    expect(banners.map((one) => one.kind)).toEqual([
      "printerUnavailable",
      "scaleUnavailable",
    ]);
  });

  it("sorts a kind it does not recognise after the kinds it does", () => {
    const banners: FailureBanner[] = [
      {
        kind: "unknown",
        severity: "blocking",
        stillWorking: [],
      } as unknown as FailureBanner,
      banner("scaleUnavailable"),
    ];

    const composed = composeBanners(banners);

    // **It is kept**, and it sits after the kinds the table knows at the same severity.
    expect(composed).toHaveLength(2);
    expect(composed[0]?.kind).toBe("scaleUnavailable");
    expect(composed[1]?.kind).toBe("unknown");
  });

  it("sorts a severity it does not recognise last rather than dropping it", () => {
    const banners: FailureBanner[] = [
      {
        kind: "scaleUnavailable",
        severity: "somethingElse",
        stillWorking: [],
      } as unknown as FailureBanner,
      banner("writebackPending", "pending"),
    ];

    const composed = composeBanners(banners);

    expect(composed).toHaveLength(2);
    expect(composed[1]?.kind).toBe("scaleUnavailable");
  });
});

describe("the unique banners", () => {
  it("keeps one banner of each kind", () => {
    const banners = [
      banner("scaleUnavailable"),
      banner("scaleUnavailable", "advisory"),
      banner("printerUnavailable", "advisory"),
    ];

    const unique = uniqueBanners(banners);

    expect(unique).toHaveLength(2);
    expect(unique.map((one) => one.kind)).toEqual([
      "scaleUnavailable",
      "printerUnavailable",
    ]);
  });

  it("keeps the first banner of the kind", () => {
    const first = banner("scaleUnavailable");
    const second = banner("scaleUnavailable", "advisory");

    expect(uniqueBanners([first, second])[0]).toBe(first);
  });
});

describe("whether the work is blocked", () => {
  it("says the work is blocked when a blocking banner is there", () => {
    expect(isBlocked([banner("scaleUnavailable")])).toBe(true);
  });

  it("says the work is not blocked when only advisory and pending banners are there", () => {
    expect(
      isBlocked([
        banner("printerUnavailable", "advisory"),
        banner("writebackPending", "pending"),
      ]),
    ).toBe(false);
  });

  it("is not blocked by no banners at all", () => {
    expect(isBlocked([])).toBe(false);
  });

  it("lists only the blocking ones", () => {
    const banners = [
      banner("scaleUnavailable"),
      banner("printerUnavailable", "advisory"),
      banner("writebackPending", "pending"),
    ];

    expect(blockingBanners(banners).map((one) => one.kind)).toEqual([
      "scaleUnavailable",
    ]);
  });
});
