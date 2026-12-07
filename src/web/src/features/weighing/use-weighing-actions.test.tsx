import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { createFakeApiClient, type FakeApiClient } from "../../test/fakes";
import type {
  SessionComponent,
  WeighingSessionView,
} from "../../api/weighing-session";
import { useWeighingActions } from "./use-weighing-actions";

/**
 * The tests of the weighing screen's flow.
 *
 * The flow is where the screen's promises are kept:
 *
 * - **a refused confirmation changes nothing** — the state is as it was, no success is shown, and
 *   every reason the station gave is on screen, one per line;
 * - **a double press of OK makes one call**, so one weighing is one record;
 * - **the PIN does not outlive the attempt** that used it.
 *
 * Nothing here waits: the station answers at once, so no test can be flaky because of how fast the
 * machine is.
 */

/** The path of the mockup's session. */
const SESSION = "/weighing-session/sessions/session-1";

/** The path of the mockup's active component. */
const COMPONENT = `${SESSION}/components/DYE-4471`;

/** The mockup's active component, with its three checks met. */
const ACTIVE: SessionComponent = {
  chemicalId: "DYE-4471",
  name: "Remazol Yellow RGB",
  kind: "DYE",
  sequence: 3,
  targetMg: 94_000,
  toleranceMg: 500,
  proposedLot: "2026-0387",
  state: "ACTIVE",
  preconditions: {
    identity: { state: "VERIFIED", verifiedChemicalId: "DYE-4471" },
    lot: { state: "CONFIRMED", lot: "2026-0387" },
    container: {
      state: "CONFIRMED",
      containerId: "C-0091",
      tag: "TAG-0091",
      type: "bucket",
      tareMg: 214_000,
    },
  },
};

/** The mockup's session, with Yellow RGB active. */
const VIEW: WeighingSessionView = {
  session: {
    sessionId: "session-1",
    batchId: "B-24187",
    operatorId: "OP-1",
    operatorName: "R. Karim",
    startedAt: "2026-08-04T07:41:00.000Z",
    status: "ACTIVE",
    components: [ACTIVE],
    activeChemicalId: "DYE-4471",
  },
  active: ACTIVE,
  suggested: null,
};

/** A gate that lets the confirmation go ahead. */
const ALLOWED = {
  canConfirm: true,
  reasons: [],
  message: "",
  scaleId: "precision",
  scaleName: "Precision Scale",
  classification: null,
  surplus: null,
  netMg: null,
};

/** A gate that blocks the confirmation for two conditions. */
const BLOCKED = {
  ...ALLOWED,
  canConfirm: false,
  reasons: ["LOT_UNCONFIRMED", "CONTAINER_UNCONFIRMED"],
  message: "This weighing cannot be confirmed yet",
};

/**
 * Builds a client that answers the session and the gate, and leaves the rest to the test.
 *
 * The confirm route is stubbed by the test itself, because the refusal is what the flow has to
 * survive.
 */
function createClient(
  routes: Parameters<typeof createFakeApiClient>[0] = [],
): FakeApiClient {
  return createFakeApiClient([
    { path: SESSION, method: "GET", body: VIEW },
    { path: `${SESSION}/gate`, method: "GET", body: ALLOWED },
    ...routes,
  ]);
}

/** Renders the flow and waits for its first read. */
async function renderFlow(client: FakeApiClient) {
  const rendered = renderHook(() =>
    useWeighingActions({ client, sessionId: "session-1" }),
  );
  await waitFor(() => {
    expect(rendered.result.current.view).not.toBeNull();
  });
  return rendered;
}

/** The one call the client was asked to make on a path. */
function callOn(
  client: FakeApiClient,
  path: string,
): { readonly method: string; readonly path: string; readonly body?: unknown } {
  const call = client.calls.find((entry) => entry.path === path);
  if (call === undefined) {
    throw new Error(`The client was never asked for ${path}`);
  }
  return call;
}

describe("the weighing screen's first read", () => {
  it("reads the session and the gate when the screen opens", async () => {
    const client = createClient();
    const { result } = await renderFlow(client);

    expect(result.current.active?.chemicalId).toBe("DYE-4471");
    expect(result.current.verdict?.canConfirm).toBe(true);
    expect(client.calls[0]?.path).toBe(SESSION);
    expect(client.calls[1]?.path).toBe(`${SESSION}/gate`);
  });

  it("carries on without a gate when the gate cannot be read", async () => {
    const client = createFakeApiClient([
      { path: SESSION, method: "GET", body: VIEW },
      {
        path: `${SESSION}/gate`,
        method: "GET",
        status: 500,
        error: { code: "INTERNAL_ERROR", message: "no" },
      },
    ]);

    const { result } = await renderFlow(client);

    // A missing verdict cannot enable the OK key, so the screen falls back to what it can see.
    expect(result.current.verdict).toBeNull();
    expect(result.current.failure).toBeNull();
  });

  it("says the station could not be reached when the session cannot be read", async () => {
    const client = createFakeApiClient([
      {
        path: SESSION,
        method: "GET",
        status: 0,
        error: {
          code: "STATION_UNREACHABLE",
          message: "no",
          isUnreachable: true,
        },
      },
    ]);

    const rendered = renderHook(() =>
      useWeighingActions({ client, sessionId: "session-1" }),
    );
    await waitFor(() => {
      expect(rendered.result.current.failure).toBe("unreachable");
    });
  });
});

describe("a refused confirmation", () => {
  /** The station's refusal, with two reasons. */
  const REFUSAL = {
    path: `${SESSION}/confirm`,
    method: "POST" as const,
    status: 422,
    error: {
      code: "CONFIRMATION_REFUSED",
      message: "This weighing cannot be confirmed yet",
      details: {
        reasons: ["LOT_UNCONFIRMED", "CONTAINER_UNCONFIRMED"],
        message: "This weighing cannot be confirmed yet",
      },
    },
  };

  it("leaves the screen's state unchanged", async () => {
    const client = createClient([REFUSAL]);
    const { result } = await renderFlow(client);

    const before = result.current.view;
    const beforeActive = result.current.active;

    await act(async () => {
      await result.current.confirm(94_100);
    });

    // A refused confirmation does not move the component and does not clear the preconditions.
    expect(result.current.active?.chemicalId).toBe(beforeActive?.chemicalId);
    expect(result.current.active?.state).toBe(beforeActive?.state);
    expect(result.current.active?.preconditions).toEqual(
      beforeActive?.preconditions,
    );
    expect(result.current.view?.active).toEqual(before?.active);
  });

  it("shows no success, and says the confirmation was refused", async () => {
    const client = createClient([REFUSAL]);
    const { result } = await renderFlow(client);

    await act(async () => {
      await result.current.confirm(94_100);
    });

    expect(result.current.failure).toBe("confirmRefused");
    // No outcome was accepted, so nothing says the weighing was recorded.
    expect(result.current.confirmOutcome).toBeNull();
  });

  it("surfaces every reason the station gave, one per line", async () => {
    const client = createClient([REFUSAL]);
    const { result } = await renderFlow(client);

    await act(async () => {
      await result.current.confirm(94_100);
    });

    // Every reason, not only the first: an operator who fixes one condition should find the next
    // one already on screen.
    expect(result.current.refusalReasons).toEqual([
      "LOT_UNCONFIRMED",
      "CONTAINER_UNCONFIRMED",
    ]);
  });

  it("keeps the station's own sentence about the refusal", async () => {
    const client = createClient([REFUSAL]);
    const { result } = await renderFlow(client);

    await act(async () => {
      await result.current.confirm(94_100);
    });

    expect(result.current.refusalMessage).toBe(
      "This weighing cannot be confirmed yet",
    );
  });

  it("reads the gate again, so a stale verdict cannot keep the key enabled", async () => {
    const client = createClient([REFUSAL]);
    const { result } = await renderFlow(client);

    const gateReadsBefore = client.countOf(`${SESSION}/gate`);

    await act(async () => {
      await result.current.confirm(94_100);
    });

    expect(client.countOf(`${SESSION}/gate`)).toBeGreaterThan(gateReadsBefore);
  });

  it("shows the reasons of an answer that was refused without an error", async () => {
    // The station may answer 200 with `accepted: false` rather than with a 422.
    const client = createClient([
      {
        path: `${SESSION}/confirm`,
        method: "POST",
        body: { accepted: false, verdict: BLOCKED },
      },
    ]);
    const { result } = await renderFlow(client);

    await act(async () => {
      await result.current.confirm(94_100);
    });

    expect(result.current.failure).toBe("confirmRefused");
    expect(result.current.refusalReasons).toEqual([
      "LOT_UNCONFIRMED",
      "CONTAINER_UNCONFIRMED",
    ]);
    expect(result.current.confirmOutcome?.accepted).toBe(false);
  });
});

describe("the double press of OK", () => {
  it("makes one call, so one weighing is one record", async () => {
    /**
     * The latch the held call waits on.
     *
     * It is an object rather than a plain variable because the assignment happens inside a
     * callback: a variable the compiler cannot see the assignment through would be narrowed away,
     * and the test would not say what it means.
     */
    const latch: { release: (() => void) | null } = { release: null };
    const gate = { ...ALLOWED };

    const client = createFakeApiClient([
      { path: SESSION, method: "GET", body: VIEW },
      { path: `${SESSION}/gate`, method: "GET", body: gate },
      {
        path: `${SESSION}/confirm`,
        method: "POST",
        body: { accepted: true, verdict: ALLOWED },
      },
    ]);

    // The first press is held in flight while the second one arrives.
    const originalPost = client.post.bind(client);
    vi.spyOn(client, "post").mockImplementation(async (path, body) => {
      if (path === `${SESSION}/confirm`) {
        await new Promise<void>((resolve) => {
          latch.release = resolve;
        });
      }
      return await originalPost(path, body);
    });

    const { result } = await renderFlow(client);

    let first: Promise<void> = Promise.resolve();
    act(() => {
      first = result.current.confirm(94_100);
    });
    // The second press arrives while the first is still travelling.
    await act(async () => {
      void result.current.confirm(94_100);
    });

    latch.release?.();
    await act(async () => {
      await first;
    });

    expect(client.countOf(`${SESSION}/confirm`)).toBe(1);
  });
});

describe("the confirmation that lands", () => {
  it("stops offering the component that was just weighed", async () => {
    /**
     * The station leaves its active pointer on the component it just weighed.
     *
     * The weighing record names that component, so the pointer is where the audit trail points —
     * but a component that is `WEIGHED` is finished, and the panel must not keep offering its
     * target and its OK key.
     */
    const weighed: SessionComponent = { ...ACTIVE, state: "WEIGHED" };
    const weighedView: WeighingSessionView = {
      session: { ...VIEW.session, components: [weighed] },
      active: weighed,
      suggested: null,
    };

    const client = createFakeApiClient([
      { path: SESSION, method: "GET", body: VIEW },
      { path: `${SESSION}/gate`, method: "GET", body: ALLOWED },
      {
        path: `${SESSION}/confirm`,
        method: "POST",
        body: { accepted: true, verdict: ALLOWED },
      },
    ]);

    const { result } = await renderFlow(client);

    // The session is re-read after the attempt, so it now shows the station's own state.
    client.answer({ path: SESSION, method: "GET", body: weighedView });

    await act(async () => {
      await result.current.confirm(94_100);
    });

    expect(result.current.view?.active?.state).toBe("WEIGHED");
    expect(result.current.active).toBeNull();
  });
});

describe("the quit", () => {
  it("puts the component back to pending and clears the preconditions", async () => {
    const pending: SessionComponent = {
      ...ACTIVE,
      state: "PENDING",
      preconditions: {
        identity: { state: "UNVERIFIED", verifiedChemicalId: null },
        lot: { state: "UNCONFIRMED", lot: null },
        container: {
          state: "UNCONFIRMED",
          containerId: null,
          tag: null,
          type: null,
          tareMg: null,
        },
      },
    };
    const pendingView: WeighingSessionView = {
      session: { ...VIEW.session, components: [pending] },
      active: pending,
      suggested: null,
    };

    const client = createClient([
      {
        path: `${COMPONENT}/quit`,
        method: "POST",
        body: pendingView,
      },
    ]);
    const { result } = await renderFlow(client);

    // The station's own answer is the pending view from here on.
    client.answer({ path: SESSION, method: "GET", body: pendingView });

    await act(async () => {
      await result.current.quit();
    });

    expect(result.current.active?.state).toBe("PENDING");
    expect(result.current.active?.preconditions?.identity.state).toBe(
      "UNVERIFIED",
    );
  });

  it("quits the component that is active, on the station's own route", async () => {
    const client = createClient([
      { path: `${COMPONENT}/quit`, method: "POST", body: VIEW },
    ]);
    const { result } = await renderFlow(client);

    await act(async () => {
      await result.current.quit();
    });

    expect(callOn(client, `${COMPONENT}/quit`).method).toBe("POST");
  });
});

describe("the tare", () => {
  it("tares the scale the screen names", async () => {
    const client = createClient([
      {
        path: "/scales/precision/tare",
        method: "POST",
        body: {
          scaleId: "precision",
          grossMg: 214_000,
          netMg: 0,
          tareMg: 214_000,
          isStable: true,
          readAt: "2026-08-04T07:43:00.000Z",
        },
      },
    ]);
    const { result } = await renderFlow(client);

    await act(async () => {
      await result.current.retare("precision", {
        targetMg: 94_000,
        toleranceMg: 500,
        scale: {
          scaleId: "precision",
          name: "Precision Scale",
          capacityMg: 3_000_000,
          resolutionMg: 100,
          displayDecimals: 4,
          isConnected: true,
        },
      });
    });

    expect(client.countOf("/scales/precision/tare")).toBe(1);
    expect(result.current.failure).toBeNull();
  });

  it("says the tare failed when the station refuses it", async () => {
    const client = createClient([
      {
        path: "/scales/precision/tare",
        method: "POST",
        status: 409,
        error: { code: "TARE_NOT_STABLE", message: "The reading is not zero." },
      },
    ]);
    const { result } = await renderFlow(client);

    await act(async () => {
      await result.current.retare("precision", {
        targetMg: 94_000,
        toleranceMg: 500,
        scale: {
          scaleId: "precision",
          name: "Precision Scale",
          capacityMg: 3_000_000,
          resolutionMg: 100,
          displayDecimals: 4,
          isConnected: true,
        },
      });
    });

    expect(result.current.failure).toBe("tareFailed");
  });
});

describe("the override", () => {
  it("sends the badge, the PIN, the reason and the reading", async () => {
    const client = createClient([
      {
        path: `${COMPONENT}/override`,
        method: "POST",
        body: {
          accepted: true,
          result: "OVERRIDDEN",
          classification: "OVER",
          override: {
            supervisorId: "SUP-7",
            supervisorName: "A. Supervisor",
            reason: "Approved.",
            authorizedAt: "2026-08-04T07:45:00.000Z",
            netMg: 100_000,
          },
        },
      },
    ]);
    const { result } = await renderFlow(client);

    await act(async () => {
      await result.current.override(
        { badgeId: "SUP-7", pin: "4711", reason: "Approved." },
        100_000,
      );
    });

    expect(callOn(client, `${COMPONENT}/override`)).toEqual({
      method: "POST",
      path: `${COMPONENT}/override`,
      body: {
        badgeId: "SUP-7",
        pin: "4711",
        reason: "Approved.",
        netMg: 100_000,
      },
    });
  });

  it("shows the component as overridden when the attempt is accepted", async () => {
    const overridden: SessionComponent = { ...ACTIVE, state: "OVERRIDDEN" };
    const overriddenView: WeighingSessionView = {
      session: { ...VIEW.session, components: [overridden] },
      active: overridden,
      suggested: null,
    };

    const client = createClient([
      {
        path: `${COMPONENT}/override`,
        method: "POST",
        body: {
          accepted: true,
          result: "OVERRIDDEN",
          classification: "OVER",
          override: {
            supervisorId: "SUP-7",
            supervisorName: "A. Supervisor",
            reason: "Approved.",
            authorizedAt: "2026-08-04T07:45:00.000Z",
            netMg: 100_000,
          },
        },
      },
    ]);
    const { result } = await renderFlow(client);

    // The session is re-read after the attempt, so it now shows the station's own state.
    client.answer({ path: SESSION, method: "GET", body: overriddenView });

    await act(async () => {
      await result.current.override(
        { badgeId: "SUP-7", pin: "4711", reason: "Approved." },
        100_000,
      );
    });

    expect(result.current.overrideOutcome?.accepted).toBe(true);
    expect(result.current.overrideOutcome?.result).toBe("OVERRIDDEN");
    // **The station's own state is the overridden one** — it is in the session view, which is
    // the station's own answer. The `active` accessor is the component being weighed, and an
    // overridden component is finished, so it is not one.
    expect(result.current.view?.active?.state).toBe("OVERRIDDEN");
    expect(result.current.active).toBeNull();
  });

  it("keeps the measurement's own classification, and does not overwrite it", async () => {
    // The record's `result` stays the classification of the reading; the supervisor's decision
    // travels beside it (ADR-1).
    const client = createClient([
      {
        path: `${COMPONENT}/override`,
        method: "POST",
        body: {
          accepted: true,
          result: "OVERRIDDEN",
          classification: "OVER",
          override: {
            supervisorId: "SUP-7",
            supervisorName: "A. Supervisor",
            reason: "Approved.",
            authorizedAt: "2026-08-04T07:45:00.000Z",
            netMg: 100_000,
          },
        },
      },
    ]);
    const { result } = await renderFlow(client);

    await act(async () => {
      await result.current.override(
        { badgeId: "SUP-7", pin: "4711", reason: "Approved." },
        100_000,
      );
    });

    expect(result.current.overrideOutcome?.classification).toBe("OVER");
  });

  it("forgets the PIN as soon as the attempt finishes", async () => {
    const client = createClient([
      {
        path: `${COMPONENT}/override`,
        method: "POST",
        body: {
          accepted: true,
          result: "OVERRIDDEN",
          override: {
            supervisorId: "SUP-7",
            supervisorName: "A. Supervisor",
            reason: "Approved.",
            authorizedAt: "2026-08-04T07:45:00.000Z",
            netMg: 100_000,
          },
        },
      },
    ]);
    const { result } = await renderFlow(client);

    act(() => {
      result.current.setDraft({
        badgeId: "SUP-7",
        pin: "4711",
        reason: "Approved.",
      });
    });

    await act(async () => {
      await result.current.override(
        { badgeId: "SUP-7", pin: "4711", reason: "Approved." },
        100_000,
      );
    });

    // The PIN is not kept anywhere: not in the draft, not in the session store.
    expect(result.current.draft.pin).toBe("");
    expect(result.current.draft.badgeId).toBe("");
    expect(result.current.isOverrideOpen).toBe(false);
  });

  it("forgets the PIN when the attempt is refused too", async () => {
    const client = createClient([
      {
        path: `${COMPONENT}/override`,
        method: "POST",
        status: 403,
        error: {
          code: "INVALID_CREDENTIALS",
          message: "That badge or PIN is not right.",
        },
      },
    ]);
    const { result } = await renderFlow(client);

    await act(async () => {
      await result.current.override(
        { badgeId: "SUP-7", pin: "4711", reason: "Approved." },
        100_000,
      );
    });

    expect(result.current.draft.pin).toBe("");
    expect(result.current.failure).toBe("overrideRefused");
  });
});

describe("the preconditions' calls", () => {
  it("tells a wrong dyestuff apart from any other failure", async () => {
    const client = createClient([
      {
        path: `${COMPONENT}/identity`,
        method: "POST",
        status: 422,
        error: {
          code: "IDENTITY_MISMATCH",
          message: "That is not the dyestuff for this component.",
          details: { scannedCode: "DYE-1180" },
        },
      },
    ]);
    const { result } = await renderFlow(client);

    await act(async () => {
      await result.current.verifyIdentity("DYE-1180-BARCODE");
    });

    expect(result.current.failure).toBe("identityMismatch");
    expect(result.current.scannedCode).toBe("DYE-1180");
  });

  it("confirms the lot on the station's own route", async () => {
    const client = createClient([
      { path: `${COMPONENT}/lot`, method: "POST", body: VIEW },
    ]);
    const { result } = await renderFlow(client);

    await act(async () => {
      await result.current.confirmLot("2026-0387");
    });

    expect(callOn(client, `${COMPONENT}/lot`)).toEqual({
      method: "POST",
      path: `${COMPONENT}/lot`,
      body: { lot: "2026-0387" },
    });
  });

  it("confirms the container on the station's own route", async () => {
    const client = createClient([
      { path: `${COMPONENT}/container`, method: "POST", body: VIEW },
    ]);
    const { result } = await renderFlow(client);

    await act(async () => {
      await result.current.confirmContainer({ containerId: "C-0091" });
    });

    expect(callOn(client, `${COMPONENT}/container`)).toEqual({
      method: "POST",
      path: `${COMPONENT}/container`,
      body: { containerId: "C-0091" },
    });
  });
});
