import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import type { SignedInOperator } from "../../api/auth";
import type {
  SupervisorException,
  SupervisorProgressBatch,
} from "../../api/supervision";
import { createSessionStore } from "../../session/session-store";
import { SessionProvider } from "../../session/session-context";
import { createFakeApiClient } from "../../test/fakes";
import { TextContext, createTextReader } from "../../text/use-text";
import { SupervisorScreen } from "./SupervisorScreen";

/** A signed-in supervisor, as the API sends it. */
const SUPERVISOR: SignedInOperator = {
  operatorId: "SV-3",
  name: "Nasima Haque",
  role: "SUPERVISOR",
};

/** A signed-in operator, as the API sends it. */
const OPERATOR: SignedInOperator = {
  operatorId: "OP-12",
  name: "Reza Karim",
  role: "OPERATOR",
};

/** A batch, as the API sends it. */
const BATCH: SupervisorProgressBatch = {
  batchId: "B-24187",
  orderNumber: "SO-9931",
  machine: "JET-04",
  shade: "Teal 4C",
  status: "WEIGHING",
  weighed: 3,
  total: 5,
  operatorId: "OP-12",
  operatorName: "Reza Karim",
  startedAt: "2026-12-04T08:10:00.000Z",
  completedAt: null,
  writeback: {
    state: "PENDING",
    confirmedAt: null,
    failureReason: "OrgaTEX is not answering",
  },
};

/** A batch whose write-back has been confirmed. */
const CONFIRMED_BATCH: SupervisorProgressBatch = {
  ...BATCH,
  batchId: "B-24190",
  orderNumber: "SO-9944",
  status: "WEIGHED",
  weighed: 7,
  total: 7,
  completedAt: "2026-12-04T09:00:00.000Z",
  writeback: {
    state: "CONFIRMED",
    confirmedAt: "2026-12-04T09:02:00.000Z",
    failureReason: null,
  },
};

/** An exception, as the API sends it. */
const EXCEPTION: SupervisorException = {
  recordId: "REC-77",
  batchId: "B-24187",
  chemicalId: "DYE-1180",
  chemicalName: "Remazol Brill. Blue RSPL",
  operatorId: "OP-12",
  operatorName: "Reza Karim",
  result: "OVER",
  actualMg: 1_252_000,
  toleranceMinMg: 1_240_000,
  toleranceMaxMg: 1_246_000,
  supervisorId: "SV-3",
  supervisorName: "Nasima Haque",
  reason: "Machine reading drifted; re-weighed by hand",
  confirmedAt: "2026-12-04T09:30:00.000Z",
  audited: true,
};

/**
 * The day the report form opens on.
 *
 * It is pinned so that the tests do not depend on the machine's own date.
 */
const NOW = new Date(2026, 11, 4, 10, 0, 0);

/**
 * Renders the screen with a session that holds one operator.
 *
 * The session is the **existing** one — the same store the app holds — and the operator is signed
 * into it exactly as the sign-in screen signs one in. There is no second way to be signed in for
 * the supervisor screens.
 */
function renderScreen(
  client: ReturnType<typeof createFakeApiClient>,
  operator: SignedInOperator | null,
) {
  const session = createSessionStore(null);
  if (operator !== null) {
    session.signIn("token-123", operator);
  }

  return {
    session,
    ...render(
      <TextContext.Provider value={createTextReader()}>
        <SessionProvider store={session}>
          <SupervisorScreen client={client} now={NOW} />
        </SessionProvider>
      </TextContext.Provider>,
    ),
  };
}

/**
 * Sets the two dates of the range.
 *
 * A date field is not a text field: the browser gives it a date, and a test has to give it one the
 * same way rather than typing characters into it.
 */
function setRange(from: string, to: string): void {
  fireEvent.change(screen.getByLabelText("From"), { target: { value: from } });
  fireEvent.change(screen.getByLabelText("To"), { target: { value: to } });
}

/** A client that answers both supervisor routes. */
function clientAnswering(
  options: {
    batches?: readonly SupervisorProgressBatch[];
    exceptions?: readonly SupervisorException[];
    progressForbidden?: boolean;
    reportForbidden?: boolean;
  } = {},
) {
  const routes = [
    {
      path: "/supervisor/progress",
      method: "GET" as const,
      ...(options.progressForbidden === true
        ? {
            error: {
              code: "FORBIDDEN",
              message: "This action needs a different role",
            },
            status: 403,
          }
        : { body: { batches: options.batches ?? [BATCH, CONFIRMED_BATCH] } }),
    },
    {
      path: "/supervisor/report?from=2026-12-01&to=2026-12-03",
      method: "GET" as const,
      ...(options.reportForbidden === true
        ? {
            error: {
              code: "FORBIDDEN",
              message: "This action needs a different role",
            },
            status: 403,
          }
        : {
            body: {
              from: "2026-12-01",
              to: "2026-12-03",
              toleranceFailureCount: options.exceptions?.length ?? 1,
              overrideCount: options.exceptions?.length ?? 1,
              exceptions: options.exceptions ?? [EXCEPTION],
              unauditedOverrideCount: 0,
            },
          }),
    },
  ];
  return createFakeApiClient(routes);
}

describe("the progress view", () => {
  it("shows each batch with how far it has got", async () => {
    // The story's first acceptance criterion: the batches show "n of N".
    const client = clientAnswering();

    renderScreen(client, SUPERVISOR);

    await waitFor(() => {
      expect(screen.getByText("3 of 5")).toBeInTheDocument();
    });
    expect(screen.getByText("7 of 7")).toBeInTheDocument();
  });

  it("shows the write-back's status on every batch", async () => {
    // The story's first acceptance criterion, second half.
    const client = clientAnswering();

    renderScreen(client, SUPERVISOR);

    await waitFor(() => {
      expect(screen.getByText("PENDING")).toBeInTheDocument();
    });
    expect(screen.getByText("CONFIRMED")).toBeInTheDocument();
  });

  it("shows the write-back's reason when it is pending", async () => {
    const client = clientAnswering();

    renderScreen(client, SUPERVISOR);

    await waitFor(() => {
      expect(screen.getByText("OrgaTEX is not answering")).toBeInTheDocument();
    });
  });

  it("shows the batch's own description", async () => {
    const client = clientAnswering();

    renderScreen(client, SUPERVISOR);

    await waitFor(() => {
      expect(screen.getByText("B-24187")).toBeInTheDocument();
    });
    // Both batches share a shade and a machine, so the cells are found within the first row.
    const row = screen.getByText("B-24187").closest("tr");
    expect(row).not.toBeNull();
    const first = within(row as HTMLElement);
    expect(first.getByText("SO-9931")).toBeInTheDocument();
    expect(first.getByText("JET-04")).toBeInTheDocument();
    expect(first.getByText("Teal 4C")).toBeInTheDocument();
  });

  it("shows an empty state when no batch is in progress", async () => {
    // The story's edge case.
    const client = clientAnswering({ batches: [] });

    renderScreen(client, SUPERVISOR);

    await waitFor(() => {
      expect(
        screen.getByText("No batches are in progress."),
      ).toBeInTheDocument();
    });
  });

  it("shows a refusal when the server refuses the session's role", async () => {
    const client = clientAnswering({ progressForbidden: true });

    renderScreen(client, SUPERVISOR);

    await waitFor(() => {
      expect(
        screen.getByText("These screens are for supervisors."),
      ).toBeInTheDocument();
    });
  });
});

describe("the period report", () => {
  it("lists the exceptions with their reasons", async () => {
    // The story's second acceptance criterion: the overrides and the failures are listed with
    // their reasons.
    const client = clientAnswering();
    const user = userEvent.setup();

    renderScreen(client, SUPERVISOR);
    await user.click(screen.getByRole("button", { name: "Report" }));
    setRange("2026-12-01", "2026-12-03");
    await user.click(screen.getByRole("button", { name: "Show report" }));

    await waitFor(() => {
      expect(
        screen.getByText("Machine reading drifted; re-weighed by hand"),
      ).toBeInTheDocument();
    });
    expect(screen.getByText("Remazol Brill. Blue RSPL")).toBeInTheDocument();
    expect(screen.getByText("Reza Karim")).toBeInTheDocument();
    expect(screen.getByText("Nasima Haque")).toBeInTheDocument();
    expect(screen.getByText("OVER")).toBeInTheDocument();
  });

  it("shows the weight in kilograms, and names the unit in the column", async () => {
    // The report's exception carries milligrams and no `kind`, so the screen shows the
    // station-wide unit (D-1) and puts the unit in the column's own name.
    const client = clientAnswering();
    const user = userEvent.setup();

    renderScreen(client, SUPERVISOR);
    await user.click(screen.getByRole("button", { name: "Report" }));
    setRange("2026-12-01", "2026-12-03");
    await user.click(screen.getByRole("button", { name: "Show report" }));

    await waitFor(() => {
      expect(screen.getByText("1.252")).toBeInTheDocument();
    });
    expect(screen.getByText("1.240 – 1.246")).toBeInTheDocument();
    expect(
      screen.getByRole("columnheader", { name: "Actual (kg)" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("columnheader", { name: "Tolerance (kg)" }),
    ).toBeInTheDocument();
  });

  it("shows the counts the API sent", async () => {
    const client = clientAnswering();
    const user = userEvent.setup();

    renderScreen(client, SUPERVISOR);
    await user.click(screen.getByRole("button", { name: "Report" }));
    setRange("2026-12-01", "2026-12-03");
    await user.click(screen.getByRole("button", { name: "Show report" }));

    await waitFor(() => {
      expect(screen.getByText("Tolerance failures")).toBeInTheDocument();
    });
    expect(screen.getByText("Overrides")).toBeInTheDocument();
  });

  it("shows an empty state for a period that holds no exceptions", async () => {
    // The story's edge case: a good range with nothing in it is an answer, and it says so in
    // different words from a refusal.
    const client = clientAnswering({ exceptions: [] });
    const user = userEvent.setup();

    renderScreen(client, SUPERVISOR);
    await user.click(screen.getByRole("button", { name: "Report" }));
    setRange("2026-12-01", "2026-12-03");
    await user.click(screen.getByRole("button", { name: "Show report" }));

    await waitFor(() => {
      expect(
        screen.getByText("There are no exceptions in this period."),
      ).toBeInTheDocument();
    });
  });

  it("opens the form on a range that is already a question", async () => {
    // The form opens on today's day, twice: one day is a perfectly good question, and a form that
    // opened empty would ask for nothing at all.
    const client = clientAnswering();
    const user = userEvent.setup();

    renderScreen(client, SUPERVISOR);
    await user.click(screen.getByRole("button", { name: "Report" }));

    expect(screen.getByLabelText("From")).toHaveValue("2026-12-04");
    expect(screen.getByLabelText("To")).toHaveValue("2026-12-04");
  });
});

describe("an operator's session", () => {
  it("is not offered the screens", async () => {
    // The story's third acceptance criterion.
    const client = clientAnswering();

    renderScreen(client, OPERATOR);

    await waitFor(() => {
      expect(
        screen.getByText("These screens are for supervisors."),
      ).toBeInTheDocument();
    });
    expect(screen.queryByText("Batch progress")).not.toBeInTheDocument();
  });

  it("makes no API call at all", async () => {
    // The requirement is stronger than "no call resolves": not a single request may be started.
    const client = clientAnswering();

    renderScreen(client, OPERATOR);

    await waitFor(() => {
      expect(
        screen.getByText("These screens are for supervisors."),
      ).toBeInTheDocument();
    });
    expect(client.calls).toEqual([]);
  });

  it("is not signed out by the refusal", async () => {
    // The screen refuses the view; it does not end the session. The API's own comment says the
    // person is signed in and must not be confused with being signed out.
    const client = clientAnswering();
    const { session } = renderScreen(client, OPERATOR);

    await waitFor(() => {
      expect(
        screen.getByText("These screens are for supervisors."),
      ).toBeInTheDocument();
    });
    expect(session.getOperator()).not.toBeNull();
    expect(session.getToken()).toBe("token-123");
  });
});

describe("a 403 from the server", () => {
  it("is shown as a refusal and does not sign the supervisor out", async () => {
    // The API answers 403 and not 401 on purpose: the person is signed in at the station.
    const client = clientAnswering({ progressForbidden: true });
    const { session } = renderScreen(client, SUPERVISOR);

    await waitFor(() => {
      expect(
        screen.getByText("These screens are for supervisors."),
      ).toBeInTheDocument();
    });
    expect(session.getOperator()).not.toBeNull();
    expect(session.getToken()).toBe("token-123");
  });

  it("is not shown as an empty period", async () => {
    // A refusal and a period that holds nothing must never look the same.
    const client = createFakeApiClient([
      {
        path: "/supervisor/progress",
        method: "GET",
        body: { batches: [] },
      },
      {
        path: "/supervisor/report?from=2026-12-01&to=2026-12-03",
        method: "GET",
        error: {
          code: "FORBIDDEN",
          message: "This action needs a different role",
        },
        status: 403,
      },
    ]);
    const user = userEvent.setup();

    renderScreen(client, SUPERVISOR);
    await user.click(screen.getByRole("button", { name: "Report" }));
    setRange("2026-12-01", "2026-12-03");
    await user.click(screen.getByRole("button", { name: "Show report" }));

    await waitFor(() => {
      expect(
        screen.getByText("These screens are for supervisors."),
      ).toBeInTheDocument();
    });
    expect(
      screen.queryByText("There are no exceptions in this period."),
    ).not.toBeInTheDocument();
  });
});

describe("a range that cannot be answered", () => {
  it("is shown as a refusal, and not as a period that held nothing", async () => {
    // The risk on this screen: conflating "you asked for something impossible" with "nothing
    // happened". The two are shown in different words and in different shapes.
    const client = clientAnswering();
    const user = userEvent.setup();

    renderScreen(client, SUPERVISOR);
    await user.click(screen.getByRole("button", { name: "Report" }));
    setRange("2026-12-03", "2026-12-01");
    await user.click(screen.getByRole("button", { name: "Show report" }));

    await waitFor(() => {
      expect(
        screen.getByText(
          "The date range cannot be answered. Both dates must be calendar days, and the range must not end before it starts.",
        ),
      ).toBeInTheDocument();
    });
    expect(
      screen.queryByText("There are no exceptions in this period."),
    ).not.toBeInTheDocument();
  });

  it("is shown in the error shape, and not in the empty state's shape", async () => {
    // The empty state is a notice; the refusal of a range is an error. The shapes are what tell
    // the two apart at a glance.
    const client = clientAnswering();
    const user = userEvent.setup();

    renderScreen(client, SUPERVISOR);
    await user.click(screen.getByRole("button", { name: "Report" }));
    setRange("2026-12-03", "2026-12-01");
    await user.click(screen.getByRole("button", { name: "Show report" }));

    const alert = await screen.findByRole("alert");
    expect(alert.className).toContain("supervisor-range-error");
    expect(alert.className).not.toContain("supervisor-empty");
  });

  it("shows the API's own reason when the server refuses the range", async () => {
    const client = createFakeApiClient([
      {
        path: "/supervisor/progress",
        method: "GET",
        body: { batches: [] },
      },
      {
        path: "/supervisor/report?from=2026-12-01&to=2026-12-03",
        method: "GET",
        error: {
          code: "SUPERVISOR_DATE_RANGE_INVALID",
          message: "The date range is not valid",
          details: { reason: "the dates must be real calendar days" },
        },
        status: 400,
      },
    ]);
    const user = userEvent.setup();

    renderScreen(client, SUPERVISOR);
    await user.click(screen.getByRole("button", { name: "Report" }));
    setRange("2026-12-01", "2026-12-03");
    await user.click(screen.getByRole("button", { name: "Show report" }));

    await waitFor(() => {
      expect(
        screen.getByText("the dates must be real calendar days"),
      ).toBeInTheDocument();
    });
    expect(
      screen.queryByText("There are no exceptions in this period."),
    ).not.toBeInTheDocument();
  });
});

describe("the report's table", () => {
  it("gives each exception its own row", async () => {
    const client = clientAnswering({
      exceptions: [
        EXCEPTION,
        {
          ...EXCEPTION,
          recordId: "REC-78",
          chemicalName: "Levelling Salt",
          result: "UNDER",
          actualMg: 1_100_000,
          toleranceMinMg: 1_240_000,
          toleranceMaxMg: 1_246_000,
          supervisorId: null,
          supervisorName: null,
          reason: null,
        },
      ],
    });
    const user = userEvent.setup();

    renderScreen(client, SUPERVISOR);
    await user.click(screen.getByRole("button", { name: "Report" }));
    setRange("2026-12-01", "2026-12-03");
    await user.click(screen.getByRole("button", { name: "Show report" }));

    await waitFor(() => {
      expect(screen.getByText("Levelling Salt")).toBeInTheDocument();
    });
    const table = screen.getByRole("table");
    expect(within(table).getAllByRole("row")).toHaveLength(3);
  });
});
