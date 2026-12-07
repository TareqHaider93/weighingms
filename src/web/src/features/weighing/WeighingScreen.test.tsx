import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import {
  createScaleProfile,
  createScaleSelectionRule,
  formatKilograms,
  quantityFromMilligrams,
  selectScale,
  WeightClassification,
} from "@weighingms/shared";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { LiveWeightReader, ScaleReadingBody } from "../../api/live-weight";
import type {
  Preconditions,
  SessionComponent,
  WeighingSessionView,
} from "../../api/weighing-session";
import { createFakeApiClient, type FakeApiClient } from "../../test/fakes";
import {
  B_24187_COMPONENTS,
  B_24187_VIEW,
  HEAVY_DUTY_SCALE,
  PRECISION_PROFILE,
  PRECISION_SCALE,
} from "../../test/weighing-fixtures";
import { TextContext, createTextReader } from "../../text/use-text";
import { WeighingScreen } from "./WeighingScreen";

/**
 * The tests of the weighing screen as a whole.
 *
 * The screen is the mockup's own layout: the header, the preconditions, the readout with the band
 * bar, the status line, the surplus panel and the action keys. These tests are about the screen
 * **as an operator sees it** — the parts are in the mockup's order, the refusal is on screen when
 * the station refuses, and a reason the text table does not know is shown as the station wrote it.
 */

/** The reader the app uses. */
const TEXT = createTextReader();

/** The path of the mockup's session. */
const SESSION = "/weighing-session/sessions/session-1";

/** The scale-selection rule: 3 kg on the precision scale, above it on the heavy-duty one. */
const RULE = createScaleSelectionRule({
  thresholdMg: 3_000_000,
  atOrBelow: createScaleProfile({
    id: PRECISION_SCALE.scaleId,
    name: PRECISION_SCALE.name,
    capacityMg: PRECISION_SCALE.capacityMg,
    resolutionMg: PRECISION_SCALE.resolutionMg,
    displayDecimals: PRECISION_SCALE.displayDecimals,
  }),
  above: createScaleProfile({
    id: HEAVY_DUTY_SCALE.scaleId,
    name: HEAVY_DUTY_SCALE.name,
    capacityMg: HEAVY_DUTY_SCALE.capacityMg,
    resolutionMg: HEAVY_DUTY_SCALE.resolutionMg,
    displayDecimals: HEAVY_DUTY_SCALE.displayDecimals,
  }),
});

/**
 * The three checks, all met.
 *
 * The mockup's own fixture carries no preconditions, so the checks read as unmet — which is the
 * right default for a station that does not report them, and the wrong scenario for a test that
 * wants to press OK. A view with the checks met is built here.
 */
const PRECONDITIONS_MET: Preconditions = {
  identity: { state: "VERIFIED", verifiedChemicalId: "DYE-4471" },
  lot: { state: "CONFIRMED", lot: "2026-0387" },
  container: {
    state: "CONFIRMED",
    containerId: "CONT-77",
    tag: "TAG-77",
    type: "Beaker",
    tareMg: 214_000,
  },
};

/**
 * The mockup's scenario with the three checks met on the active component.
 *
 * Every other component keeps the mockup's own facts, so the rail still shows the mockup's batch
 * and its progress.
 */
const READY_VIEW: WeighingSessionView = {
  session: {
    ...B_24187_VIEW.session,
    components: B_24187_COMPONENTS.map((component): SessionComponent =>
      component.chemicalId === "DYE-4471"
        ? { ...component, preconditions: PRECONDITIONS_MET }
        : component,
    ),
  },
  active: (() => {
    const active = B_24187_COMPONENTS[2];
    return active === undefined
      ? null
      : { ...active, preconditions: PRECONDITIONS_MET };
  })(),
  suggested: B_24187_VIEW.suggested,
};

/**
 * A reader that hands the screen one reading and then keeps quiet.
 *
 * **The reading arrives through `watch`, not through `read`.** The live-weight hook watches the
 * scale and keeps whatever the reader hands it, so a reader that never calls back leaves the
 * screen with no weight at all — which is the station's own behaviour when the scale is silent,
 * and not what these tests are about.
 */
function createReader(netMg: number): LiveWeightReader {
  const reading: ScaleReadingBody = {
    scaleId: PRECISION_SCALE.scaleId,
    grossMg: netMg + 214_000,
    netMg,
    tareMg: 214_000,
    isStable: true,
    readAt: "2026-08-04T07:42:00.000Z",
    lagMs: 12,
    classification:
      netMg > 94_500
        ? WeightClassification.OVER
        : netMg < 93_500
          ? WeightClassification.UNDER
          : WeightClassification.ACCEPTABLE,
    hints: { isTargetAchieved: false, isApproaching: false },
    surplus: null,
  };
  return {
    isSupported: false,
    async read() {
      return reading;
    },
    watch(_scaleId, _context, onReading) {
      onReading(reading);
      return () => undefined;
    },
  };
}

/** The gate's answer when the station may confirm. */
const GATE_ALLOWS = {
  canConfirm: true,
  reasons: [] as string[],
  message: "",
  scaleId: PRECISION_SCALE.scaleId,
  scaleName: PRECISION_SCALE.name,
  classification: null,
  surplus: null,
  netMg: null,
};

/** Builds a client that answers the session, the gate and the overshoot. */
function createClient(
  routes: Parameters<typeof createFakeApiClient>[0] = [],
): FakeApiClient {
  return createFakeApiClient([
    { path: SESSION, method: "GET", body: READY_VIEW },
    { path: `${SESSION}/gate`, method: "GET", body: GATE_ALLOWS },
    { path: `${SESSION}/overshoot`, method: "GET", body: { state: {} } },
    {
      path: `${SESSION}/overshoot?netMg=94000`,
      method: "GET",
      body: { state: {} },
    },
    ...routes,
  ]);
}

/** Renders the screen. */
function renderScreen(client: FakeApiClient, netMg = 94_000): void {
  render(
    <TextContext.Provider value={TEXT}>
      <WeighingScreen
        client={client}
        sessionId="session-1"
        reader={createReader(netMg)}
        rule={RULE}
        scales={[PRECISION_SCALE, HEAVY_DUTY_SCALE]}
      />
    </TextContext.Provider>,
  );
}

afterEach(() => {
  cleanup();
});

/**
 * Waits for the OK key to be ready, and returns it.
 *
 * **The key's readiness is the station's answer, so the test waits for the answer.** The screen
 * renders nothing until the session has been read, and the gate is read after that — until the
 * gate has answered there is no verdict, and a key enabled before the verdict would be a key the
 * station may refuse. So the test waits for the key to appear and to become enabled rather than
 * pressing it blind: a test that pressed it early would be testing a race, not the screen.
 */
async function waitForReadyOkKey(): Promise<HTMLButtonElement> {
  await waitFor(() => {
    expect(screen.getByRole("button", { name: /OK/ })).toBeInTheDocument();
  });
  const ok = screen.getByRole("button", { name: /OK/ }) as HTMLButtonElement;
  await waitFor(() => {
    expect(ok.disabled).toBe(false);
  });
  return ok;
}

describe("the weighing screen", () => {
  it("shows the header, the preconditions, the readout and the action keys together", async () => {
    renderScreen(createClient());

    await waitFor(() => {
      expect(
        screen.getByRole("banner", { name: TEXT.t("weigh.header.title") }),
      ).toBeInTheDocument();
    });

    expect(
      screen.getByRole("region", { name: TEXT.t("preconditions.title") }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("group", { name: "Live weight readout" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: TEXT.t("actions.title") }),
    ).toBeInTheDocument();
  });

  it("names the chemical and the scale the rule selected", async () => {
    renderScreen(createClient());

    await waitFor(() => {
      expect(
        screen.getByRole("banner", { name: TEXT.t("weigh.header.title") }),
      ).toBeInTheDocument();
    });

    // The header names the chemical; the rail also names it, so the header is asked.
    const header = screen.getByRole("banner", {
      name: TEXT.t("weigh.header.title"),
    });
    expect(header.textContent).toContain("Remazol Yellow RGB");
    expect(header.textContent).toContain(PRECISION_SCALE.name);
  });

  it("says the scale was chosen automatically", async () => {
    renderScreen(createClient());

    await waitFor(() => {
      expect(screen.getByText("automatic")).toBeInTheDocument();
    });
  });

  it("offers no way to choose the scale", async () => {
    renderScreen(createClient());

    await waitFor(() => {
      expect(
        screen.getByRole("banner", { name: TEXT.t("weigh.header.title") }),
      ).toBeInTheDocument();
    });

    // The badge is a span, not a button.
    const badge = document.querySelector(".weigh-header-scale-mode");
    expect(badge?.tagName).toBe("SPAN");
  });

  it("shows what each unmet precondition is missing", async () => {
    // The mockup's own fixture carries no preconditions, so all three checks read as unmet.
    const client = createFakeApiClient([
      { path: SESSION, method: "GET", body: B_24187_VIEW },
      { path: `${SESSION}/gate`, method: "GET", body: GATE_ALLOWS },
      { path: `${SESSION}/overshoot`, method: "GET", body: { state: {} } },
    ]);

    render(
      <TextContext.Provider value={TEXT}>
        <WeighingScreen
          client={client}
          sessionId="session-1"
          reader={createReader(94_000)}
          rule={RULE}
          scales={[PRECISION_SCALE, HEAVY_DUTY_SCALE]}
        />
      </TextContext.Provider>,
    );

    await waitFor(() => {
      expect(
        screen.getByText(TEXT.t("preconditions.missing.identity")),
      ).toBeInTheDocument();
    });
    expect(
      screen.getByText(TEXT.t("preconditions.missing.container")),
    ).toBeInTheDocument();
  });

  it("shows the four action keys", async () => {
    renderScreen(createClient());

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /OK/ })).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: /Re-tare/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Quit/ })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Supervisor override/ }),
    ).toBeInTheDocument();
  });

  it("shows no surplus panel when the weighing is inside the band", async () => {
    renderScreen(createClient());

    await waitFor(() => {
      expect(
        screen.getByRole("group", { name: "Live weight readout" }),
      ).toBeInTheDocument();
    });
    expect(
      screen.queryByRole("region", { name: TEXT.t("surplus.title") }),
    ).not.toBeInTheDocument();
  });

  it("shows the surplus panel when the station reports a surplus", async () => {
    const client = createFakeApiClient([
      { path: SESSION, method: "GET", body: READY_VIEW },
      { path: `${SESSION}/gate`, method: "GET", body: GATE_ALLOWS },
      {
        path: `${SESSION}/overshoot?netMg=100000`,
        method: "GET",
        body: {
          state: {
            isOvershooting: true,
            classification: "OVER",
            surplus: { amountMg: 6_000, percentOfTarget: 6.38 },
            hints: { isTargetAchieved: false, isApproaching: false },
            targetMg: 94_000,
            netMg: 100_000,
            message: "",
          },
        },
      },
    ]);

    renderScreen(client, 100_000);

    await waitFor(() => {
      expect(
        screen.getByRole("region", { name: TEXT.t("surplus.title") }),
      ).toBeInTheDocument();
    });
  });
});

describe("the screen when the station refuses a confirmation", () => {
  /**
   * The station's refusal, with two reasons — one of which the text table does not know by name.
   *
   * The unknown reason is the point of the test: a refusal that names a condition this build
   * cannot word must still be visible.
   */
  const REFUSAL = {
    path: `${SESSION}/confirm`,
    method: "POST" as const,
    status: 422,
    error: {
      code: "CONFIRMATION_REFUSED",
      message: "This weighing cannot be confirmed yet",
      details: {
        reasons: ["LOT_UNCONFIRMED", "A_CONDITION_THIS_BUILD_DOES_NOT_KNOW"],
        message: "This weighing cannot be confirmed yet",
      },
    },
  };

  it("shows the refusal on screen, with every reason", async () => {
    const client = createClient([REFUSAL]);
    renderScreen(client);

    // The refusal is a real answer from the station: the screen must show it rather than swallow
    // it. The confirm is pressed by the operator, so the test presses it too.
    const ok = await waitForReadyOkKey();
    ok.click();

    await waitFor(() => {
      expect(screen.getByRole("alert")).toBeInTheDocument();
    });

    const reasons = screen.getAllByRole("listitem");
    const texts = reasons.map((reason) => reason.textContent);
    expect(texts).toContain(TEXT.t("actions.reasons.LOT_UNCONFIRMED"));
  });

  it("shows a reason the text table does not know as the station wrote it", async () => {
    const client = createClient([REFUSAL]);
    renderScreen(client);

    const ok = await waitForReadyOkKey();
    ok.click();

    await waitFor(() => {
      expect(
        screen.getByText("A_CONDITION_THIS_BUILD_DOES_NOT_KNOW"),
      ).toBeInTheDocument();
    });
  });

  it("shows no success when the confirmation was refused", async () => {
    const client = createClient([REFUSAL]);
    renderScreen(client);

    const ok = await waitForReadyOkKey();
    ok.click();

    await waitFor(() => {
      expect(screen.getByRole("alert")).toBeInTheDocument();
    });

    // The component is still active: a refused confirmation moves nothing.
    const rail = screen.getByRole("complementary", {
      name: "Recipe components",
    });
    expect(rail.textContent).toContain("Remazol Yellow RGB");
  });
});

describe("the screen's own wiring", () => {
  it("reads the session, the gate and the overshoot when it opens", async () => {
    const client = createClient();

    renderScreen(client);

    await waitFor(() => {
      expect(client.countOf(SESSION)).toBeGreaterThan(0);
    });
    expect(client.countOf(`${SESSION}/gate`)).toBeGreaterThan(0);
    expect(
      client.calls.some((call) => call.path.startsWith(`${SESSION}/overshoot`)),
    ).toBe(true);
  });

  it("reads the overshoot for the reading that is on the screen", async () => {
    const client = createClient();

    renderScreen(client, 94_000);

    await waitFor(() => {
      expect(
        client.calls.some((call) => call.path.includes("netMg=94000")),
      ).toBe(true);
    });
  });

  it("reads the overshoot once per reading, not once per render", async () => {
    const client = createClient();

    renderScreen(client, 94_000);

    await waitFor(() => {
      expect(
        client.calls.some((call) => call.path.includes("netMg=94000")),
      ).toBe(true);
    });

    // A report read on every render would ask the station forever, because each answer is a
    // render. The screen must ask once per reading.
    expect(client.countOf(`${SESSION}/overshoot?netMg=94000`)).toBe(1);
  });
});

describe("the recipe rail", () => {
  it("is the rail bolt 028 built, and it still shows the mockup's batch", async () => {
    const client = createClient();

    renderScreen(client);

    await waitFor(() => {
      expect(screen.getByText("B-24187")).toBeInTheDocument();
    });
    expect(screen.getByText("2 of 5 components weighed")).toBeInTheDocument();
    expect(B_24187_COMPONENTS).toHaveLength(5);
  });
});

/**
 * A session the operator has not chosen a component in yet.
 *
 * **This is how a session opens.** The station suggests the next component in recipe order and
 * the operator picks the one to weigh, so a freshly opened session has no active component at all.
 */
const UNSELECTED_VIEW: WeighingSessionView = {
  session: {
    ...B_24187_VIEW.session,
    activeChemicalId: null,
    components: B_24187_COMPONENTS.map((component): SessionComponent => ({
      ...component,
      state: "PENDING",
      actualMg: null,
    })),
  },
  active: null,
  suggested: B_24187_COMPONENTS[0] ?? null,
};

describe("the weighing screen before a component is chosen", () => {
  it("shows the rail, so the operator has something to choose from", async () => {
    const client = createFakeApiClient([
      { path: SESSION, method: "GET", body: UNSELECTED_VIEW },
      { path: `${SESSION}/gate`, method: "GET", body: GATE_ALLOWS },
      { path: `${SESSION}/overshoot`, method: "GET", body: { state: {} } },
    ]);

    render(
      <TextContext.Provider value={TEXT}>
        <WeighingScreen
          client={client}
          sessionId="session-1"
          reader={createReader(94_000)}
          rule={RULE}
          scales={[PRECISION_SCALE, HEAVY_DUTY_SCALE]}
        />
      </TextContext.Provider>,
    );

    // The rail is how the operator chooses, so a screen without it is a screen they cannot use.
    await waitFor(() => {
      expect(
        screen.getByRole("complementary", { name: TEXT.t("rail.label") }),
      ).toBeInTheDocument();
    });
    expect(screen.getByText("B-24187")).toBeInTheDocument();
  });

  it("says that a component is to be chosen, in the station's own words", async () => {
    const client = createFakeApiClient([
      { path: SESSION, method: "GET", body: UNSELECTED_VIEW },
      { path: `${SESSION}/gate`, method: "GET", body: GATE_ALLOWS },
      { path: `${SESSION}/overshoot`, method: "GET", body: { state: {} } },
    ]);

    render(
      <TextContext.Provider value={TEXT}>
        <WeighingScreen
          client={client}
          sessionId="session-1"
          reader={createReader(94_000)}
          rule={RULE}
          scales={[PRECISION_SCALE, HEAVY_DUTY_SCALE]}
        />
      </TextContext.Provider>,
    );

    await waitFor(() => {
      expect(
        screen.getByText(TEXT.t("status.situations.NO_COMPONENT")),
      ).toBeInTheDocument();
    });
  });

  it("disables every key, and says that no component is being weighed", async () => {
    const client = createFakeApiClient([
      { path: SESSION, method: "GET", body: UNSELECTED_VIEW },
      { path: `${SESSION}/gate`, method: "GET", body: GATE_ALLOWS },
      { path: `${SESSION}/overshoot`, method: "GET", body: { state: {} } },
    ]);

    render(
      <TextContext.Provider value={TEXT}>
        <WeighingScreen
          client={client}
          sessionId="session-1"
          reader={createReader(94_000)}
          rule={RULE}
          scales={[PRECISION_SCALE, HEAVY_DUTY_SCALE]}
        />
      </TextContext.Provider>,
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /OK/ })).toBeInTheDocument();
    });
    const ok = screen.getByRole("button", { name: /OK/ }) as HTMLButtonElement;
    expect(ok.disabled).toBe(true);
    expect(
      screen.getByText(TEXT.t("actions.reasons.NO_ACTIVE_COMPONENT")),
    ).toBeInTheDocument();
  });

  it("shows the suggested component's target, so the operator sees what is next", async () => {
    const client = createFakeApiClient([
      { path: SESSION, method: "GET", body: UNSELECTED_VIEW },
      { path: `${SESSION}/gate`, method: "GET", body: GATE_ALLOWS },
      { path: `${SESSION}/overshoot`, method: "GET", body: { state: {} } },
    ]);

    render(
      <TextContext.Provider value={TEXT}>
        <WeighingScreen
          client={client}
          sessionId="session-1"
          reader={createReader(94_000)}
          rule={RULE}
          scales={[PRECISION_SCALE, HEAVY_DUTY_SCALE]}
        />
      </TextContext.Provider>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole("group", { name: "Live weight readout" }),
      ).toBeInTheDocument();
    });
    const readout = screen.getByRole("group", {
      name: "Live weight readout",
    });
    // The target cell carries the suggested component's own target. The other two cells read "--",
    // because nothing is on the scale until a component is chosen.
    const suggested = UNSELECTED_VIEW.suggested;
    expect(suggested).not.toBeNull();
    expect(readout.textContent).toContain(
      formatKilograms(
        quantityFromMilligrams(suggested?.targetMg ?? 0),
        PRECISION_PROFILE,
      ),
    );
  });
});

describe("choosing a component from the rail", () => {
  it("asks the station to make the row the active one", async () => {
    const first = UNSELECTED_VIEW.suggested;
    expect(first).not.toBeNull();

    const client = createFakeApiClient([
      { path: SESSION, method: "GET", body: UNSELECTED_VIEW },
      { path: `${SESSION}/gate`, method: "GET", body: GATE_ALLOWS },
      { path: `${SESSION}/overshoot`, method: "GET", body: { state: {} } },
      {
        path: `${SESSION}/components/${first?.chemicalId ?? ""}/select`,
        method: "POST",
        body: {
          ...UNSELECTED_VIEW,
          active: first,
          session: {
            ...UNSELECTED_VIEW.session,
            activeChemicalId: first?.chemicalId ?? null,
          },
        },
      },
    ]);

    render(
      <TextContext.Provider value={TEXT}>
        <WeighingScreen
          client={client}
          sessionId="session-1"
          reader={createReader(94_000)}
          rule={RULE}
          scales={[PRECISION_SCALE, HEAVY_DUTY_SCALE]}
        />
      </TextContext.Provider>,
    );

    const rail = await screen.findByRole("complementary", {
      name: TEXT.t("rail.label"),
    });
    const row = within(rail).getAllByRole("button")[0];
    await waitFor(() => {
      expect(row).toBeEnabled();
    });
    if (row === undefined) {
      throw new Error("the rail has no rows");
    }
    fireEvent.click(row);

    await waitFor(() => {
      expect(
        client.countOf(
          `${SESSION}/components/${first?.chemicalId ?? ""}/select`,
        ),
      ).toBe(1);
    });
  });

  it("makes the chosen row the active one, and the panel follow it", async () => {
    const first = UNSELECTED_VIEW.suggested;
    const second = B_24187_COMPONENTS[2];
    expect(first).not.toBeNull();
    expect(second).not.toBeNull();

    const selected: WeighingSessionView = {
      ...UNSELECTED_VIEW,
      active: second ?? null,
      suggested: first ?? null,
      session: {
        ...UNSELECTED_VIEW.session,
        activeChemicalId: second?.chemicalId ?? null,
        components: UNSELECTED_VIEW.session.components.map(
          (component): SessionComponent =>
            component.chemicalId === second?.chemicalId
              ? { ...component, state: "ACTIVE" }
              : component,
        ),
      },
    };

    const client = createFakeApiClient([
      { path: SESSION, method: "GET", body: UNSELECTED_VIEW },
      { path: `${SESSION}/gate`, method: "GET", body: GATE_ALLOWS },
      { path: `${SESSION}/overshoot`, method: "GET", body: { state: {} } },
      {
        path: `${SESSION}/components/${second?.chemicalId ?? ""}/select`,
        method: "POST",
        body: selected,
      },
    ]);

    render(
      <TextContext.Provider value={TEXT}>
        <WeighingScreen
          client={client}
          sessionId="session-1"
          reader={createReader(94_000)}
          rule={RULE}
          scales={[PRECISION_SCALE, HEAVY_DUTY_SCALE]}
        />
      </TextContext.Provider>,
    );

    const rail = await screen.findByRole("complementary", {
      name: TEXT.t("rail.label"),
    });
    const rows = within(rail).getAllByRole("button");
    const target = rows.find((row) =>
      (row.getAttribute("aria-label") ?? "").includes(
        second?.name ?? "@@nothing@@",
      ),
    );
    expect(target).toBeDefined();
    fireEvent.click(target as HTMLElement);

    await waitFor(() => {
      expect(
        client.countOf(
          `${SESSION}/components/${second?.chemicalId ?? ""}/select`,
        ),
      ).toBe(1);
    });

    await waitFor(() => {
      const current = within(
        screen.getByRole("complementary", { name: TEXT.t("rail.label") }),
      ).getAllByRole("button");
      expect(current[2]).toHaveAttribute("data-active", "true");
    });
  });
});

describe("the confirmation that lands", () => {
  it("moves the panel on to the next component, and says the last one is done", async () => {
    const weighed = B_24187_COMPONENTS[2];
    expect(weighed).not.toBeNull();

    /**
     * The station's own state after the confirmation.
     *
     * **The station leaves its active pointer on the component it just weighed** — the weighing
     * record names it, so the pointer is where the audit trail points — but the component is
     * `WEIGHED`, and the panel must move on to the next one.
     */
    const weighedView: WeighingSessionView = {
      ...READY_VIEW,
      active: weighed ? { ...weighed, state: "WEIGHED" } : null,
      session: {
        ...READY_VIEW.session,
        components: READY_VIEW.session.components.map(
          (component): SessionComponent =>
            component.chemicalId === weighed?.chemicalId
              ? { ...component, state: "WEIGHED" }
              : component,
        ),
      },
    };

    const client = createClient([
      {
        path: `${SESSION}/confirm`,
        method: "POST",
        body: { accepted: true, verdict: GATE_ALLOWS },
      },
    ]);

    /**
     * The station's state changes when the confirmation lands.
     *
     * **The screen reads the session again straight after the confirmation**, so the route's
     * answer has to change with the station's own state — a stub that always answered the same
     * thing would bring back the state from before the confirmation, and the panel would never
     * move on. The swap happens as the confirmation is answered, which is when the station has
     * actually weighed the component.
     */
    const originalPost = client.post.bind(client);
    vi.spyOn(client, "post").mockImplementation(async (path, body) => {
      const answer = await originalPost(path, body);
      if (path === `${SESSION}/confirm`) {
        client.answer({ path: SESSION, method: "GET", body: weighedView });
      }
      return answer;
    });

    renderScreen(client);

    const ok = await waitForReadyOkKey();
    fireEvent.click(ok);

    await waitFor(() => {
      expect(client.countOf(`${SESSION}/confirm`)).toBe(1);
    });

    await waitFor(() => {
      expect(
        screen.getByText(TEXT.t("status.situations.COMPONENT_WEIGHED")),
      ).toBeInTheDocument();
    });

    // **The panel shows the next component, not the one that was just weighed.**
    const next = READY_VIEW.suggested;
    expect(next).not.toBeNull();
    // The scale the rule picked for that component, so the target is written the way the screen
    // writes it.
    const nextScale = selectScale(
      quantityFromMilligrams(next?.targetMg ?? 0),
      RULE,
    );
    expect(
      screen.getByText(
        formatKilograms(quantityFromMilligrams(next?.targetMg ?? 0), nextScale),
      ),
    ).toBeInTheDocument();

    // **And the OK key is not offered for a component nobody is weighing.**
    expect(
      (screen.getByRole("button", { name: /OK/ }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });
});
