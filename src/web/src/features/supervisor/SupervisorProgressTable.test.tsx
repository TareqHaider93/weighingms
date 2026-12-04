import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { SupervisorProgressBatch } from "../../api/supervision";
import { TextContext, createTextReader } from "../../text/use-text";
import { SupervisorProgressTable } from "./SupervisorProgressTable";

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
  status: "WEIGHED",
  weighed: 7,
  total: 7,
  writeback: {
    state: "CONFIRMED",
    confirmedAt: "2026-12-04T09:02:00.000Z",
    failureReason: null,
  },
};

/** Renders the table with the English text. */
function renderTable(batches: readonly SupervisorProgressBatch[]) {
  return render(
    <TextContext.Provider value={createTextReader()}>
      <SupervisorProgressTable batches={batches} />
    </TextContext.Provider>,
  );
}

describe("the progress table", () => {
  it("gives the table a caption for a screen reader", () => {
    renderTable([BATCH]);

    expect(
      screen.getByText("Batches being weighed and batches weighed"),
    ).toBeInTheDocument();
  });

  it("shows one row per batch", () => {
    renderTable([BATCH, CONFIRMED_BATCH]);

    const table = screen.getByRole("table");
    expect(within(table).getAllByRole("row")).toHaveLength(3);
  });

  it("shows the progress as the API sent it", () => {
    // The "n of N" is the server's arithmetic and is not re-derived here.
    renderTable([BATCH]);

    const row = screen.getByText("B-24187").closest("tr");
    expect(row).not.toBeNull();
    expect(within(row as HTMLElement).getByText("3 of 5")).toBeInTheDocument();
  });

  it("shows the write-back's state as a word", () => {
    renderTable([BATCH, CONFIRMED_BATCH]);

    expect(screen.getByText("PENDING")).toBeInTheDocument();
    expect(screen.getByText("CONFIRMED")).toBeInTheDocument();
  });

  it("shows the write-back's reason when it is pending", () => {
    renderTable([BATCH]);

    expect(screen.getByText("OrgaTEX is not answering")).toBeInTheDocument();
  });

  it("shows no reason when the write-back has been confirmed", () => {
    renderTable([CONFIRMED_BATCH]);

    expect(
      screen.queryByText("OrgaTEX is not answering"),
    ).not.toBeInTheDocument();
  });

  it("shows the batch's own state", () => {
    renderTable([BATCH, CONFIRMED_BATCH]);

    expect(screen.getByText("Weighing")).toBeInTheDocument();
    expect(screen.getByText("Weighed")).toBeInTheDocument();
  });

  it("renders no rows at all when there are no batches", () => {
    renderTable([]);

    const table = screen.getByRole("table");
    expect(within(table).getAllByRole("row")).toHaveLength(1);
  });
});
