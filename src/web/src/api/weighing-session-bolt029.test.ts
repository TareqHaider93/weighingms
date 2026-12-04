import { describe, expect, it } from "vitest";

import { createFakeApiClient } from "../test/fakes";
import {
  confirmContainer,
  confirmLot,
  confirmWeighing,
  overrideWeighing,
  quitComponent,
  readGate,
  readOvershoot,
  verifyIdentity,
} from "./weighing-session";

/**
 * The tests of the weighing screen's own calls.
 *
 * **The paths and the bodies are the station's own**, so these tests are about them: a wrong path
 * is a wrong screen, and the UI must not guess. The answers are read defensively, so a station
 * that sends a shape this build does not know must not crash the screen.
 */

/** The path of the mockup's session. */
const SESSION = "/weighing-session/sessions/session-1";

/** The path of the mockup's active component. */
const COMPONENT = `${SESSION}/components/DYE-4471`;

/** A gate verdict, as the station reports it. */
const GATE = {
  canConfirm: false,
  reasons: ["LOT_UNCONFIRMED", "CONTAINER_UNCONFIRMED"],
  message: "This weighing cannot be confirmed yet",
  scaleId: "precision",
  scaleName: "Precision Scale",
  classification: null,
  surplus: null,
  netMg: null,
};

describe("the preconditions' calls", () => {
  it("verifies the identity on the station's own route", async () => {
    const client = createFakeApiClient([
      { path: `${COMPONENT}/identity`, method: "POST", body: { session: {} } },
    ]);

    await verifyIdentity(client, "session-1", "DYE-4471", "DYE-4471-BARCODE");

    expect(client.calls[0]).toEqual({
      method: "POST",
      path: `${COMPONENT}/identity`,
      body: { code: "DYE-4471-BARCODE" },
    });
  });

  it("confirms the lot on the station's own route", async () => {
    const client = createFakeApiClient([
      { path: `${COMPONENT}/lot`, method: "POST", body: { session: {} } },
    ]);

    await confirmLot(client, "session-1", "DYE-4471", "2026-0387");

    expect(client.calls[0]).toEqual({
      method: "POST",
      path: `${COMPONENT}/lot`,
      body: { lot: "2026-0387" },
    });
  });

  it("confirms the container by its id", async () => {
    const client = createFakeApiClient([
      {
        path: `${COMPONENT}/container`,
        method: "POST",
        body: { session: {} },
      },
    ]);

    await confirmContainer(client, "session-1", "DYE-4471", {
      containerId: "C-0091",
    });

    expect(client.calls[0]?.body).toEqual({ containerId: "C-0091" });
  });

  it("confirms the container by its tag", async () => {
    const client = createFakeApiClient([
      {
        path: `${COMPONENT}/container`,
        method: "POST",
        body: { session: {} },
      },
    ]);

    await confirmContainer(client, "session-1", "DYE-4471", {
      tag: "TAG-0091",
    });

    expect(client.calls[0]?.body).toEqual({ tag: "TAG-0091" });
  });

  it("escapes a component id that needs it", async () => {
    const client = createFakeApiClient([
      {
        path: `${SESSION}/components/DYE%2F4471/lot`,
        method: "POST",
        body: { session: {} },
      },
    ]);

    await confirmLot(client, "session-1", "DYE/4471", "2026-0387");

    expect(client.calls[0]?.path).toBe(`${SESSION}/components/DYE%2F4471/lot`);
  });

  it("passes the station's own refusal on, so the caller can show its reason", async () => {
    const client = createFakeApiClient([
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

    await expect(
      verifyIdentity(client, "session-1", "DYE-4471", "DYE-1180-BARCODE"),
    ).rejects.toMatchObject({
      code: "IDENTITY_MISMATCH",
      details: { scannedCode: "DYE-1180" },
    });
  });
});

describe("the gate and the overshoot", () => {
  it("reads the gate on the station's own route", async () => {
    const client = createFakeApiClient([
      { path: `${SESSION}/gate`, method: "GET", body: GATE },
    ]);

    const verdict = await readGate(client, "session-1");

    expect(client.calls[0]?.path).toBe(`${SESSION}/gate`);
    expect(verdict.canConfirm).toBe(false);
    expect(verdict.reasons).toEqual([
      "LOT_UNCONFIRMED",
      "CONTAINER_UNCONFIRMED",
    ]);
    expect(verdict.message).toBe("This weighing cannot be confirmed yet");
  });

  it("keeps a reason it does not know as a string, rather than dropping it", async () => {
    const client = createFakeApiClient([
      {
        path: `${SESSION}/gate`,
        method: "GET",
        body: { ...GATE, reasons: ["A_REASON_THIS_BUILD_DOES_NOT_KNOW"] },
      },
    ]);

    const verdict = await readGate(client, "session-1");

    expect(verdict.reasons).toEqual(["A_REASON_THIS_BUILD_DOES_NOT_KNOW"]);
  });

  it("reads a verdict of an unknown shape as a refusal", async () => {
    const client = createFakeApiClient([
      { path: `${SESSION}/gate`, method: "GET", body: { nonsense: true } },
    ]);

    const verdict = await readGate(client, "session-1");

    // A body the UI does not understand is not permission.
    expect(verdict.canConfirm).toBe(false);
    expect(verdict.reasons).toEqual([]);
  });

  it("reads the overshoot without a reading", async () => {
    const client = createFakeApiClient([
      { path: `${SESSION}/overshoot`, method: "GET", body: { state: {} } },
    ]);

    await readOvershoot(client, "session-1", null);

    expect(client.calls[0]?.path).toBe(`${SESSION}/overshoot`);
  });

  it("reads the overshoot for the reading that is on the screen", async () => {
    const client = createFakeApiClient([
      {
        path: `${SESSION}/overshoot?netMg=100000`,
        method: "GET",
        body: { state: {} },
      },
    ]);

    await readOvershoot(client, "session-1", 100_000);

    expect(client.calls[0]?.path).toBe(`${SESSION}/overshoot?netMg=100000`);
  });

  it("reads a report whose state is missing as no surplus", async () => {
    const client = createFakeApiClient([
      { path: `${SESSION}/overshoot`, method: "GET", body: {} },
    ]);

    const report = await readOvershoot(client, "session-1", null);

    expect(report.state.surplus).toBeNull();
    expect(report.state.isOvershooting).toBe(false);
  });
});

describe("the confirmation", () => {
  it("sends the reading that is on the screen", async () => {
    const client = createFakeApiClient([
      {
        path: `${SESSION}/confirm`,
        method: "POST",
        body: { accepted: true, verdict: { canConfirm: true } },
      },
    ]);

    const outcome = await confirmWeighing(client, "session-1", 94_100);

    expect(client.calls[0]).toEqual({
      method: "POST",
      path: `${SESSION}/confirm`,
      body: { netMg: 94_100 },
    });
    expect(outcome.accepted).toBe(true);
  });

  it("reads an answer that was not accepted as a refusal, with every reason", async () => {
    const client = createFakeApiClient([
      {
        path: `${SESSION}/confirm`,
        method: "POST",
        body: { accepted: false, verdict: GATE },
      },
    ]);

    const outcome = await confirmWeighing(client, "session-1", 94_100);

    expect(outcome.accepted).toBe(false);
    expect(outcome.verdict.reasons).toEqual([
      "LOT_UNCONFIRMED",
      "CONTAINER_UNCONFIRMED",
    ]);
  });

  it("passes the station's own refusal on, so the caller can show its reason", async () => {
    const client = createFakeApiClient([
      {
        path: `${SESSION}/confirm`,
        method: "POST",
        status: 422,
        error: {
          code: "CONFIRMATION_REFUSED",
          message: "This weighing cannot be confirmed yet",
          details: {
            reasons: ["LOT_UNCONFIRMED", "CONTAINER_UNCONFIRMED"],
            message: "This weighing cannot be confirmed yet",
          },
        },
      },
    ]);

    await expect(
      confirmWeighing(client, "session-1", 94_100),
    ).rejects.toMatchObject({
      code: "CONFIRMATION_REFUSED",
      details: {
        reasons: ["LOT_UNCONFIRMED", "CONTAINER_UNCONFIRMED"],
      },
    });
  });
});

describe("the quit", () => {
  it("abandons the component on the station's own route", async () => {
    const client = createFakeApiClient([
      { path: `${COMPONENT}/quit`, method: "POST", body: { session: {} } },
    ]);

    await quitComponent(client, "session-1", "DYE-4471");

    expect(client.calls[0]?.path).toBe(`${COMPONENT}/quit`);
  });
});

describe("the override", () => {
  it("sends the badge, the PIN, the reason and the reading to the station's route", async () => {
    const client = createFakeApiClient([
      {
        path: `${COMPONENT}/override`,
        method: "POST",
        body: { accepted: true, result: "OVERRIDDEN" },
      },
    ]);

    await overrideWeighing(client, "session-1", "DYE-4471", {
      badgeId: "SUP-7",
      pin: "4711",
      reason: "Approved.",
      netMg: 100_000,
    });

    expect(client.calls[0]).toEqual({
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

  it("reads an accepted override as OVERRIDDEN, with its authorisation", async () => {
    const client = createFakeApiClient([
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

    const outcome = await overrideWeighing(client, "session-1", "DYE-4471", {
      badgeId: "SUP-7",
      pin: "4711",
      reason: "Approved.",
      netMg: 100_000,
    });

    expect(outcome.accepted).toBe(true);
    expect(outcome.result).toBe("OVERRIDDEN");
    expect(outcome.classification).toBe("OVER");
    expect(outcome.override?.supervisorName).toBe("A. Supervisor");
  });

  it("reads an answer that was not accepted as a refusal", async () => {
    const client = createFakeApiClient([
      {
        path: `${COMPONENT}/override`,
        method: "POST",
        body: {
          accepted: false,
          verdict: {
            canOverride: false,
            reasons: ["OVERRIDE_NOT_ALLOWED"],
            message: "This weight is within the tolerance",
          },
        },
      },
    ]);

    const outcome = await overrideWeighing(client, "session-1", "DYE-4471", {
      badgeId: "SUP-7",
      pin: "4711",
      reason: "Approved.",
      netMg: 100_000,
    });

    expect(outcome.accepted).toBe(false);
    expect(outcome.result).toBeNull();
    expect(outcome.verdict.reasons).toEqual(["OVERRIDE_NOT_ALLOWED"]);
  });
});
