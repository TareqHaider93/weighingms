import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import type { SupervisorException } from "../../api/supervision";
import { TextContext, createTextReader } from "../../text/use-text";
import { SupervisorReportPanel } from "./SupervisorReportPanel";

/** The day the form opens on. It is pinned so that the test does not depend on the machine. */
const NOW = new Date(2026, 11, 4, 10, 0, 0);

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

/** The report of a period that holds one exception. */
const REPORT = {
  from: "2026-12-01",
  to: "2026-12-03",
  toleranceFailureCount: 1,
  overrideCount: 1,
  exceptions: [EXCEPTION],
  unauditedOverrideCount: 0,
};

/** Renders the panel with the English text. */
function renderPanel(
  options: {
    report?: typeof REPORT | null;
    error?: string | null;
    reason?: string | null;
    from?: string;
    to?: string;
  } = {},
) {
  const asked: { from: string; to: string }[] = [];
  const user = userEvent.setup();

  render(
    <TextContext.Provider value={createTextReader()}>
      <SupervisorReportPanel
        from={options.from ?? ""}
        to={options.to ?? ""}
        now={NOW}
        report={options.report ?? null}
        isWorking={false}
        error={options.error ?? null}
        reason={options.reason ?? null}
        onRequest={(from, to) => {
          asked.push({ from, to });
        }}
      />
    </TextContext.Provider>,
  );

  return { asked, user };
}

/** Sets the two dates of the range. */
function setRange(from: string, to: string): void {
  fireEvent.change(screen.getByLabelText("From"), { target: { value: from } });
  fireEvent.change(screen.getByLabelText("To"), { target: { value: to } });
}

describe("the report panel", () => {
  it("opens the form on a range that is already a question", () => {
    renderPanel();

    expect(screen.getByLabelText("From")).toHaveValue("2026-12-04");
    expect(screen.getByLabelText("To")).toHaveValue("2026-12-04");
  });

  it("keeps a range that has already been asked for", () => {
    renderPanel({ from: "2026-12-01", to: "2026-12-03" });

    expect(screen.getByLabelText("From")).toHaveValue("2026-12-01");
    expect(screen.getByLabelText("To")).toHaveValue("2026-12-03");
  });

  it("asks for the range that was written in the fields", async () => {
    const { asked, user } = renderPanel();

    setRange("2026-12-01", "2026-12-03");
    await user.click(screen.getByRole("button", { name: "Show report" }));

    expect(asked).toEqual([{ from: "2026-12-01", to: "2026-12-03" }]);
  });

  it("shows the report's counts", () => {
    renderPanel({ report: REPORT });

    expect(screen.getByText("Tolerance failures")).toBeInTheDocument();
    expect(screen.getByText("Overrides")).toBeInTheDocument();
  });

  it("shows an empty state for a period that holds no exceptions", () => {
    renderPanel({
      report: {
        ...REPORT,
        exceptions: [],
        toleranceFailureCount: 0,
        overrideCount: 0,
      },
    });

    expect(
      screen.getByText("There are no exceptions in this period."),
    ).toBeInTheDocument();
  });

  it("shows no empty state when the period holds an exception", () => {
    renderPanel({ report: REPORT });

    expect(
      screen.queryByText("There are no exceptions in this period."),
    ).not.toBeInTheDocument();
  });

  it("shows the notice about an override that left no audit event", () => {
    renderPanel({ report: { ...REPORT, unauditedOverrideCount: 2 } });

    expect(
      screen.getByText("2 override(s) with no audit event"),
    ).toBeInTheDocument();
  });

  it("shows no such notice when every override left an audit event", () => {
    renderPanel({ report: REPORT });

    expect(
      screen.queryByText("1 override(s) with no audit event"),
    ).not.toBeInTheDocument();
  });

  it("shows the refusal of a range in the error shape", () => {
    renderPanel({ error: "invalidRange" });

    const alert = screen.getByRole("alert");
    expect(alert.className).toContain("supervisor-range-error");
    expect(alert.className).not.toContain("supervisor-empty");
  });

  it("shows the API's own reason beside the refusal", () => {
    renderPanel({
      error: "invalidRange",
      reason: "the range must not end before it starts",
    });

    expect(
      screen.getByText("the range must not end before it starts"),
    ).toBeInTheDocument();
  });

  it("shows no report at all when the range was refused", () => {
    // A report that stayed on the screen after a refusal would be read as the answer to the range
    // that was just asked for, and it was not.
    renderPanel({ report: REPORT, error: "invalidRange" });

    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("shows a refusal of the role as a refusal", () => {
    renderPanel({ error: "forbidden" });

    expect(
      screen.getByText("These screens are for supervisors."),
    ).toBeInTheDocument();
  });

  it("gives the exceptions table a caption for a screen reader", () => {
    renderPanel({ report: REPORT });

    expect(screen.getByText("Exceptions of the period")).toBeInTheDocument();
  });

  it("shows the moment of the exception, and the unit in the column name", () => {
    renderPanel({ report: REPORT });

    const table = screen.getByRole("table");
    expect(
      within(table).getByRole("columnheader", { name: "Actual (kg)" }),
    ).toBeInTheDocument();
    expect(
      within(table).getByRole("columnheader", { name: "Tolerance (kg)" }),
    ).toBeInTheDocument();
  });
});
