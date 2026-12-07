import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { ConfigurationBody } from "../../api/configuration";
import { createSessionStore } from "../../session/session-store";
import { SessionProvider } from "../../session/session-context";
import { createFakeApiClient, type FakeApiClient } from "../../test/fakes";
import {
  B_24187_VIEW,
  HEAVY_DUTY_SCALE,
  PRECISION_SCALE,
} from "../../test/weighing-fixtures";
import { TextContext, createTextReader } from "../../text/use-text";
import { WeighingRoute } from "./WeighingRoute";

/**
 * The tests of the weighing route: the container that opens the session and hands the weighing
 * screen its rule and its scales.
 *
 * The container is what makes the weighing screen reachable at all, so these tests are about the
 * handover: the session is opened, the configuration and the scales are read, and the screen is
 * shown. They are also about what the container does **not** do — it does not decide which scale
 * is used, and it does not keep a session id of its own.
 */

/** The configuration, as the API reports it. */
const CONFIGURATION: ConfigurationBody = {
  scales: [
    {
      scaleId: PRECISION_SCALE.scaleId,
      name: PRECISION_SCALE.name,
      capacityMg: PRECISION_SCALE.capacityMg,
      resolutionMg: PRECISION_SCALE.resolutionMg,
      displayDecimals: PRECISION_SCALE.displayDecimals,
      calibrationDueDate: null,
    },
    {
      scaleId: HEAVY_DUTY_SCALE.scaleId,
      name: HEAVY_DUTY_SCALE.name,
      capacityMg: HEAVY_DUTY_SCALE.capacityMg,
      resolutionMg: HEAVY_DUTY_SCALE.resolutionMg,
      displayDecimals: HEAVY_DUTY_SCALE.displayDecimals,
      calibrationDueDate: null,
    },
  ],
  rule: {
    thresholdMg: 3_000_000,
    approachingPercentageBasisPoints: 250,
    smallScaleId: PRECISION_SCALE.scaleId,
    largeScaleId: HEAVY_DUTY_SCALE.scaleId,
  },
  defaultTolerances: [],
};

/** The scales, as `GET /scales` reports them. */
const SCALES = {
  scales: [PRECISION_SCALE, HEAVY_DUTY_SCALE],
};

/** The client the container talks to, answering the three calls it makes. */
function clientAnswering(
  overrides: {
    readonly configuration?: ConfigurationBody;
    readonly scales?: typeof SCALES;
  } = {},
): FakeApiClient {
  return createFakeApiClient([
    {
      method: "POST",
      path: "/weighing-session/sessions",
      body: B_24187_VIEW,
    },
    {
      method: "GET",
      path: "/config",
      body: overrides.configuration ?? CONFIGURATION,
    },
    {
      method: "GET",
      path: "/scales",
      body: overrides.scales ?? SCALES,
    },
    {
      method: "GET",
      path: "/weighing-session/sessions/session-1",
      body: B_24187_VIEW,
    },
  ]);
}

/** Renders the container with a batch open. */
function renderRoute(client: FakeApiClient): void {
  const store = createSessionStore(null);
  store.setBatch({ batchId: "B-24187" });

  render(
    <TextContext.Provider value={createTextReader()}>
      <SessionProvider store={store}>
        <WeighingRoute client={client} />
      </SessionProvider>
    </TextContext.Provider>,
  );
}

afterEach(() => {
  cleanup();
});

describe("the weighing route", () => {
  it("opens the session for the batch and reads the configuration and the scales", async () => {
    const client = clientAnswering();

    renderRoute(client);

    await waitFor(() => {
      expect(client.countOf("/weighing-session/sessions")).toBe(1);
    });
    expect(client.countOf("/config")).toBe(1);
    expect(client.countOf("/scales")).toBe(1);
  });

  it("shows the weighing screen once the session is open", async () => {
    renderRoute(clientAnswering());

    await waitFor(() => {
      expect(
        screen.getByRole("complementary", { name: /Recipe components/ }),
      ).toBeInTheDocument();
    });
  });

  it("says so when the session could not be opened", async () => {
    const client = createFakeApiClient([
      {
        method: "POST",
        path: "/weighing-session/sessions",
        error: {
          code: "SESSION_REFUSED",
          message: "No",
          isUnreachable: true,
        },
      },
    ]);

    renderRoute(client);

    await waitFor(() => {
      expect(
        screen.getByText(
          "The station cannot be reached. Try again in a moment.",
        ),
      ).toBeInTheDocument();
    });
  });

  it("names the operator who already has the batch open", async () => {
    const client = createFakeApiClient([
      {
        method: "POST",
        path: "/weighing-session/sessions",
        error: {
          code: "SESSION_OWNED_BY_ANOTHER_OPERATOR",
          message: "This batch is already being weighed by another operator",
          details: { batchId: "B-24187", operatorName: "R. Karim" },
        },
      },
    ]);

    renderRoute(client);

    await waitFor(() => {
      expect(
        screen.getByText(/already being weighed by R\. Karim/),
      ).toBeInTheDocument();
    });
  });

  it("says so when the station does not know the batch", async () => {
    const client = createFakeApiClient([
      {
        method: "POST",
        path: "/weighing-session/sessions",
        error: {
          code: "BATCH_NOT_FOUND",
          message: "No batch has this id",
        },
      },
    ]);

    renderRoute(client);

    await waitFor(() => {
      expect(screen.getByText(/does not know this batch/)).toBeInTheDocument();
    });
  });

  it("says so when the recipe is empty", async () => {
    const client = createFakeApiClient([
      {
        method: "POST",
        path: "/weighing-session/sessions",
        error: {
          code: "SESSION_RECIPE_EMPTY",
          message: "The recipe has no components",
        },
      },
    ]);

    renderRoute(client);

    await waitFor(() => {
      expect(screen.getByText(/no recipe to weigh/)).toBeInTheDocument();
    });
  });

  it("falls back to the generic sentence for a refusal the station did not name", async () => {
    const client = createFakeApiClient([
      {
        method: "POST",
        path: "/weighing-session/sessions",
        error: {
          code: "SOMETHING_NEW",
          message: "No",
        },
      },
    ]);

    renderRoute(client);

    await waitFor(() => {
      expect(
        screen.getByText(
          "The weighing session could not be opened. Try again.",
        ),
      ).toBeInTheDocument();
    });
  });

  it("says so when there is no batch open to weigh", () => {
    const store = createSessionStore(null);

    render(
      <TextContext.Provider value={createTextReader()}>
        <SessionProvider store={store}>
          <WeighingRoute client={clientAnswering()} />
        </SessionProvider>
      </TextContext.Provider>,
    );

    expect(
      screen.getByText("No batch is open. Choose one from the queue."),
    ).toBeInTheDocument();
  });
});
