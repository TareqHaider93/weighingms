import { describe, expect, it } from "vitest";

import { createFakeApiClient } from "../test/fakes";
import { B_24187_VIEW } from "../test/weighing-fixtures";
import {
  COMPONENT_STATES,
  isComponentState,
  readSession,
  selectComponent,
  startSession,
} from "./weighing-session";

/**
 * The tests of the weighing-session boundary.
 *
 * The routes are the API's own, so the tests are about the paths and the bodies the UI sends —
 * because a wrong path is a wrong screen, and the UI must not guess.
 */

/** The path of one session. */
const SESSION_PATH = "/weighing-session/sessions/session-1";

describe("the weighing session", () => {
  it("knows the four states a component can be in", () => {
    expect(COMPONENT_STATES).toEqual([
      "PENDING",
      "ACTIVE",
      "WEIGHED",
      "OVERRIDDEN",
    ]);
  });

  it("recognises a state the API sent, and nothing else", () => {
    expect(isComponentState("PENDING")).toBe(true);
    expect(isComponentState("OVERRIDDEN")).toBe(true);
    expect(isComponentState("SKIPPED")).toBe(false);
    expect(isComponentState(null)).toBe(false);
    expect(isComponentState(7)).toBe(false);
  });

  it("starts a session for a batch, and sends the batch's id", async () => {
    const client = createFakeApiClient([
      {
        path: "/weighing-session/sessions",
        method: "POST",
        body: B_24187_VIEW,
      },
    ]);

    const view = await startSession(client, "B-24187");

    expect(view.session.batchId).toBe("B-24187");
    expect(client.calls[0]).toEqual({
      method: "POST",
      path: "/weighing-session/sessions",
      body: { batchId: "B-24187" },
    });
  });

  it("reads a session by its id", async () => {
    const client = createFakeApiClient([
      { path: SESSION_PATH, method: "GET", body: B_24187_VIEW },
    ]);

    const view = await readSession(client, "session-1");

    expect(view.active?.chemicalId).toBe("DYE-4471");
    expect(view.suggested?.chemicalId).toBe("AUX-0101");
    expect(client.calls[0]?.path).toBe(SESSION_PATH);
  });

  it("selects a component on the station's own route", async () => {
    const path =
      "/weighing-session/sessions/session-1/components/AUX-0101/select";
    const client = createFakeApiClient([
      { path, method: "POST", body: B_24187_VIEW },
    ]);

    const view = await selectComponent(client, "session-1", "AUX-0101");

    expect(view.session.activeChemicalId).toBe("DYE-4471");
    expect(client.calls[0]).toEqual({ method: "POST", path });
  });

  it("escapes a component id that needs it", async () => {
    const path =
      "/weighing-session/sessions/session-1/components/DYE%2F4471/select";
    const client = createFakeApiClient([
      { path, method: "POST", body: B_24187_VIEW },
    ]);

    await selectComponent(client, "session-1", "DYE/4471");

    expect(client.calls[0]?.path).toBe(path);
  });

  it("passes the station's own refusal on, so the caller shows the station's reason", async () => {
    const path =
      "/weighing-session/sessions/session-1/components/DYE-1180/select";
    const client = createFakeApiClient([
      {
        path,
        method: "POST",
        status: 409,
        error: {
          code: "COMPONENT_ALREADY_WEIGHED",
          message: "That component has already been weighed.",
        },
      },
    ]);

    await expect(
      selectComponent(client, "session-1", "DYE-1180"),
    ).rejects.toMatchObject({ code: "COMPONENT_ALREADY_WEIGHED" });
  });
});
