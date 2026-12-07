import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { BatchQueueEntry } from "../../api/batch-queue";
import { TextContext, createTextReader } from "../../text/use-text";
import { BatchQueueTable } from "./BatchQueueTable";

/**
 * The tests of the queue table's own rows.
 *
 * The table is the mockup's own table, and the mockup marks the open batch's row. The mark is a
 * raised ground **and** `aria-current`, so the row is named as the current one and not only
 * tinted.
 */

/** The four seed batches, as the API sends them. */
const BATCHES: BatchQueueEntry[] = [
  {
    batchId: "B-24187",
    orderNumber: "SO-9931",
    machine: "JET-04",
    fabricDescription: "100% CTN knit",
    shade: "Teal 4C",
    componentCount: 5,
    status: "RELEASED",
    selectable: true,
  },
  {
    batchId: "B-24188",
    orderNumber: "SO-9931",
    machine: "JET-07",
    fabricDescription: "100% CTN knit",
    shade: "Teal 4C",
    componentCount: 5,
    status: "QUEUED",
    selectable: false,
    reason: "Not released",
  },
];

/** Renders the table with the English text table. */
function renderTable(selectedBatchId: string | null): void {
  render(
    <TextContext.Provider value={createTextReader()}>
      <BatchQueueTable
        rows={BATCHES}
        onChoose={() => undefined}
        selectedBatchId={selectedBatchId}
      />
    </TextContext.Provider>,
  );
}

/** The row of a batch. */
function rowOf(batchId: string): HTMLElement {
  const cell = screen.getByText(batchId);
  const row = cell.closest("tr");
  if (row === null) {
    throw new Error(`No row carries ${batchId}`);
  }
  return row;
}

describe("the queue table", () => {
  it("marks the open batch's row, and names it as the current one", () => {
    renderTable("B-24187");

    const row = rowOf("B-24187");
    expect(row).toHaveClass("queue-row-selected");
    expect(row).toHaveAttribute("aria-current", "true");
  });

  it("leaves the other rows unmarked", () => {
    renderTable("B-24187");

    const row = rowOf("B-24188");
    expect(row).not.toHaveClass("queue-row-selected");
    expect(row).not.toHaveAttribute("aria-current");
  });

  it("marks a blocked row as well as a pickable one", () => {
    renderTable("B-24188");

    const row = rowOf("B-24188");
    expect(row).toHaveClass("queue-row-blocked");
    expect(row).toHaveClass("queue-row-selected");
  });

  it("marks nothing when no batch is open", () => {
    renderTable(null);

    expect(rowOf("B-24187")).not.toHaveClass("queue-row-selected");
  });

  it("gives every row its own status word, so the table reads without colour", () => {
    renderTable(null);

    const released = within(rowOf("B-24187")).getByText("Released");
    const queued = within(rowOf("B-24188")).getByText("Queued");

    expect(released).toBeInTheDocument();
    expect(queued).toBeInTheDocument();
  });
});
