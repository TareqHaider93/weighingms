import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import type { CompletionSummary } from "../../api/completion";
import { createFakeApiClient } from "../../test/fakes";
import { TextContext, createTextReader } from "../../text/use-text";
import { CompletionScreen } from "./CompletionScreen";

/**
 * The review of a completed batch.
 *
 * **The review is the completion view.** Story 011 asks for it to reuse the completion view rather
 * than duplicate it, and these tests prove that by showing the same component with the review's
 * heading and notice, and by asserting that the read-only view has no weighing control on it.
 */

/** The stored summary of a finished batch. */
const STORED_SUMMARY: CompletionSummary = {
  batchId: "B-24187",
  sessionId: "S-1",
  recipeId: "R-1",
  recipeName: "Teal 4C",
  components: [
    {
      chemicalId: "DYE-1180",
      name: "Remazol Brill. Blue RSPL",
      kind: "DYE",
      sequence: 1,
      targetMg: 1_240_000,
      actualMg: 1_241_500,
      toleranceMinMg: 1_234_000,
      toleranceMaxMg: 1_246_000,
      status: "WEIGHED",
      override: null,
    },
  ],
  totalDispensedMg: 35_322_000,
  startedAt: "2026-12-04T07:41:00.000Z",
  completedAt: "2026-12-04T07:48:22.000Z",
  elapsedMs: 442_000,
  operatorId: "OP-1",
  operatorName: "R. Karim",
  overrides: [],
  allWithinTolerance: true,
  writeback: {
    state: "PENDING",
    confirmedAt: null,
    failureReason: "ORGATEX_UNREACHABLE",
  },
  print: {
    state: "PRINTED",
    printedAt: "2026-12-04T07:48:25.000Z",
    failureReason: null,
  },
};

/** A client that answers the stored summary of the finished batch. */
function clientAnswering(summary: CompletionSummary = STORED_SUMMARY) {
  return createFakeApiClient([
    {
      path: "/weighing-session/batches/B-24187/summary",
      method: "GET",
      body: summary,
    },
    {
      path: "/tickets/B-24187",
      method: "GET",
      body: { batchId: "B-24187", printJobs: [] },
    },
    {
      path: "/writeback/batches/B-24187/retry",
      method: "POST",
      body: {
        batchId: "B-24187",
        state: "CONFIRMED",
        confirmedAt: "2026-12-04T09:00:00.000Z",
        idempotencyKey: "key-3",
      },
    },
  ]);
}

/** Renders the review with the English text table. */
function renderReview() {
  return render(
    <TextContext.Provider value={createTextReader()}>
      <CompletionScreen client={clientAnswering()} batchId="B-24187" isReview />
    </TextContext.Provider>,
  );
}

describe("the review of a completed batch", () => {
  it("shows the review's own heading", async () => {
    renderReview();

    await waitFor(() => {
      expect(screen.getByText("Batch review")).toBeInTheDocument();
    });
    expect(screen.queryByText("Batch weighed")).not.toBeInTheDocument();
  });

  it("shows the stored summary of the finished batch", async () => {
    renderReview();

    await waitFor(() => {
      expect(screen.getByText("Components weighed")).toBeInTheDocument();
    });
    expect(screen.getByText("1 of 1")).toBeInTheDocument();
    expect(screen.getByText("35.322 kg")).toBeInTheDocument();
    expect(screen.getByText("7 min 22 s")).toBeInTheDocument();
    expect(screen.getByText("R. Karim")).toBeInTheDocument();
  });

  it("shows the stored ticket's components", async () => {
    renderReview();

    await waitFor(() => {
      expect(screen.getByText("Remazol Brill. Blue RSPL")).toBeInTheDocument();
    });
    expect(screen.getByText("1241.500 g")).toBeInTheDocument();
  });

  it("shows the pending write-back with a retry, for a supervisor", async () => {
    // The story's edge case: "Batch with PENDING write-back → Shows PENDING with Retry for a
    // supervisor."
    renderReview();

    await waitFor(() => {
      expect(screen.getByText("Written to OrgaTEX")).toBeInTheDocument();
    });
    expect(screen.getByText(/PENDING/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("says that the view is read-only", async () => {
    renderReview();

    await waitFor(() => {
      expect(screen.getByText(/read-only/)).toBeInTheDocument();
    });
  });

  it("has no weighing action at all", async () => {
    // The story's criterion: "Given the review, when it is shown, then no weighing action is
    // possible." The screen has nothing that could weigh anything, so there is nothing to disable.
    renderReview();

    await waitFor(() => {
      expect(screen.getByText("Remazol Brill. Blue RSPL")).toBeInTheDocument();
    });
    const names = screen
      .getAllByRole("button")
      .map((button) => button.textContent?.trim() ?? "");
    expect(names).toEqual(
      expect.arrayContaining([
        expect.stringContaining("Print ticket"),
        expect.stringContaining("Next batch"),
      ]),
    );
    expect(names.some((name) => name.includes("Confirm"))).toBe(false);
    expect(names.some((name) => name.includes("Weigh"))).toBe(false);
    expect(names.some((name) => name.includes("Override"))).toBe(false);
  });

  it("makes no request that could weigh anything", async () => {
    const client = clientAnswering();
    render(
      <TextContext.Provider value={createTextReader()}>
        <CompletionScreen client={client} batchId="B-24187" isReview />
      </TextContext.Provider>,
    );

    await waitFor(() => {
      expect(screen.getByText("Remazol Brill. Blue RSPL")).toBeInTheDocument();
    });
    // The only calls are the reads: the stored summary, and the batch's print jobs for the ticket
    // preview. Neither of them could weigh anything.
    expect(client.calls.map((call) => call.path)).toEqual([
      "/weighing-session/batches/B-24187/summary",
      "/tickets/B-24187",
    ]);
  });

  it("is the same view as the completion, not a second one", async () => {
    // The review and the completion render the same component. The only differences are the
    // heading and the read-only notice; every summary field is shown the same way.
    const { unmount } = renderReview();

    await waitFor(() => {
      expect(screen.getByText("35.322 kg")).toBeInTheDocument();
    });
    const reviewFields = screen
      .getAllByText(/R\. Karim|35\.322 kg|7 min 22 s|1 of 1/)
      .map((node) => node.textContent);
    unmount();

    render(
      <TextContext.Provider value={createTextReader()}>
        <CompletionScreen client={clientAnswering()} batchId="B-24187" />
      </TextContext.Provider>,
    );

    await waitFor(() => {
      expect(screen.getByText("35.322 kg")).toBeInTheDocument();
    });
    const completionFields = screen
      .getAllByText(/R\. Karim|35\.322 kg|7 min 22 s|1 of 1/)
      .map((node) => node.textContent);
    expect(reviewFields).toEqual(completionFields);
  });

  it("retries the pending write-back, so a supervisor can settle it", async () => {
    const client = clientAnswering();
    render(
      <TextContext.Provider value={createTextReader()}>
        <CompletionScreen client={client} batchId="B-24187" isReview />
      </TextContext.Provider>,
    );

    await waitFor(() => {
      expect(screen.getByText("Written to OrgaTEX")).toBeInTheDocument();
    });
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() => {
      expect(client.countOf("/writeback/batches/B-24187/retry")).toBe(1);
    });
  });
});
