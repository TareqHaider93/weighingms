import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import type {
  BatchPrintJobs,
  CompletionSummary,
  PrintResult,
} from "../../api/completion";
import { createFakeApiClient } from "../../test/fakes";
import { TextContext, createTextReader } from "../../text/use-text";
import { CompletionScreen } from "./CompletionScreen";

/**
 * The completion screen.
 *
 * **The summary here is the API's own**, stubbed into the route and not put into the screen. The
 * story's technical note is "Nothing on this screen is static text", and a screen that carried its
 * own figures would be the very thing the story forbids.
 */
const SUMMARY: CompletionSummary = {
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
    {
      chemicalId: "AUX-0101",
      name: "Sodium Sulphate",
      kind: "AUXILIARY",
      sequence: 2,
      targetMg: 24_000_000,
      actualMg: 23_980_000,
      toleranceMinMg: 23_880_000,
      toleranceMaxMg: 24_120_000,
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
    state: "CONFIRMED",
    confirmedAt: "2026-12-04T07:48:22.000Z",
    failureReason: null,
  },
  print: {
    state: "PRINTED",
    printedAt: "2026-12-04T07:48:25.000Z",
    failureReason: null,
  },
};

/** The ticket, as the printer received it. */
const TICKET: PrintResult["ticket"] = {
  batchId: "B-24187",
  orderNumber: "SO-9931",
  machine: "JET-04",
  shade: "Teal 4C",
  date: "2026-12-04T07:48:22.000Z",
  operator: "R. Karim",
  statusLine: "ALL WITHIN TOLERANCE",
  barcode: "B-24187",
  isReprint: false,
  components: [
    {
      name: "Remazol Brill. Blue RSPL",
      kind: "DYE",
      target: { value: "1240.000", unit: "g" },
      actual: { value: "1241.500", unit: "g" },
    },
  ],
  fullNames: ["Remazol Brill. Blue RSPL"],
};

/** The print jobs of the batch, as the API keeps them. */
const PRINT_JOBS: BatchPrintJobs = {
  batchId: "B-24187",
  printJobs: [
    {
      idempotencyKey: "key-1",
      batchId: "B-24187",
      state: "PRINTED",
      isReprint: false,
      printedAt: "2026-12-04T07:48:25.000Z",
      summary: {
        batchId: "B-24187",
        orderNumber: "SO-9931",
        machine: "JET-04",
        shade: "Teal 4C",
        date: "2026-12-04T07:48:22.000Z",
        operator: "R. Karim",
        batchStatus: "WEIGHED",
        components: [
          {
            name: "Remazol Brill. Blue RSPL",
            kind: "DYE",
            targetMg: 1_240_000,
            actualMg: 1_241_500,
          },
          {
            name: "Sodium Sulphate",
            kind: "AUXILIARY",
            targetMg: 24_000_000,
            actualMg: 23_980_000,
          },
        ],
      },
    },
  ],
};

/** A client that answers the summary and the writes. */
function clientAnswering(
  options: {
    summary?: CompletionSummary;
    summaryFails?: boolean;
    printResult?: PrintResult;
    printJobs?: BatchPrintJobs;
  } = {},
) {
  return createFakeApiClient([
    {
      path: "/weighing-session/batches/B-24187/summary",
      method: "GET",
      ...(options.summaryFails === true
        ? {
            error: {
              code: "STATION_UNREACHABLE",
              message: "The station could not be reached",
              isUnreachable: true,
            },
            status: 0,
          }
        : { body: options.summary ?? SUMMARY }),
    },
    {
      path: "/tickets/B-24187",
      method: "GET",
      body: options.printJobs ?? PRINT_JOBS,
    },
    {
      path: "/tickets/B-24187/retry",
      method: "POST",
      body:
        options.printResult ??
        ({
          batchId: "B-24187",
          state: "PRINTED",
          idempotencyKey: "key-1",
          isReprint: false,
          printedAt: "2026-12-04T07:52:00.000Z",
          ticket: TICKET,
        } satisfies PrintResult),
    },
    {
      path: "/tickets/B-24187/reprint",
      method: "POST",
      body: {
        batchId: "B-24187",
        state: "PRINTED",
        idempotencyKey: "key-2",
        isReprint: true,
        printedAt: "2026-12-04T07:55:00.000Z",
        ticket: { ...TICKET, isReprint: true },
      } satisfies PrintResult,
    },
    {
      path: "/writeback/batches/B-24187/retry",
      method: "POST",
      body: {
        batchId: "B-24187",
        state: "CONFIRMED",
        confirmedAt: "2026-12-04T07:52:00.000Z",
        idempotencyKey: "key-3",
      },
    },
  ]);
}

/** Renders the screen with the English text table. */
function renderScreen(
  props: Partial<React.ComponentProps<typeof CompletionScreen>> = {},
) {
  return render(
    <TextContext.Provider value={createTextReader()}>
      <CompletionScreen
        client={clientAnswering()}
        batchId="B-24187"
        {...props}
      />
    </TextContext.Provider>,
  );
}

describe("the completion screen", () => {
  it("shows the heading", async () => {
    renderScreen();

    await waitFor(() => {
      expect(screen.getByText("Batch weighed")).toBeInTheDocument();
    });
  });

  it("lists the components, the tolerance answer, the total, the elapsed time and the operator", async () => {
    renderScreen();

    await waitFor(() => {
      expect(screen.getByText("Components weighed")).toBeInTheDocument();
    });
    expect(screen.getByText("All within tolerance")).toBeInTheDocument();
    expect(screen.getByText("Total dispensed")).toBeInTheDocument();
    expect(screen.getByText("Elapsed")).toBeInTheDocument();
    expect(screen.getByText("Operator")).toBeInTheDocument();
  });

  it("shows the components' count from the summary", async () => {
    renderScreen();

    await waitFor(() => {
      expect(screen.getByText("Components weighed")).toBeInTheDocument();
    });
    expect(screen.getByText("2 of 2")).toBeInTheDocument();
  });

  it("shows the tolerance answer the API gave", async () => {
    renderScreen();

    await waitFor(() => {
      expect(screen.getByText("All within tolerance")).toBeInTheDocument();
    });
    expect(screen.getByText("YES")).toBeInTheDocument();
  });

  it("shows NO when the API says a batch was not within tolerance", async () => {
    // The story's edge case: "Batch with an override → 'All within tolerance' shows NO".
    // The screen does not work the answer out from the components: the API says so.
    const overridden: CompletionSummary = {
      ...SUMMARY,
      allWithinTolerance: false,
    };
    renderScreen({ client: clientAnswering({ summary: overridden }) });

    await waitFor(() => {
      expect(screen.getByText("All within tolerance")).toBeInTheDocument();
    });
    expect(screen.getByText("NO")).toBeInTheDocument();
    expect(screen.queryByText("YES")).not.toBeInTheDocument();
  });

  it("shows the total from the summary, in kilograms", async () => {
    renderScreen();

    await waitFor(() => {
      expect(screen.getByText("Total dispensed")).toBeInTheDocument();
    });
    expect(screen.getByText("35.322 kg")).toBeInTheDocument();
  });

  it("shows the elapsed time from the summary, as minutes and seconds", async () => {
    renderScreen();

    await waitFor(() => {
      expect(screen.getByText("Elapsed")).toBeInTheDocument();
    });
    expect(screen.getByText("7 min 22 s")).toBeInTheDocument();
  });

  it("shows the operator from the summary", async () => {
    renderScreen();

    await waitFor(() => {
      expect(screen.getByText("Operator")).toBeInTheDocument();
    });
    // The operator's name is on the summary row and on the ticket beside it, so the row is asked
    // for by the key that names it.
    const row = screen.getByText("Operator").closest(".summary-row");
    expect(
      within(row as HTMLElement).getByText("R. Karim"),
    ).toBeInTheDocument();
  });

  it("shows a confirmed write-back with its time", async () => {
    renderScreen();

    await waitFor(() => {
      expect(screen.getByText("Written to OrgaTEX")).toBeInTheDocument();
    });
    expect(screen.getByText(/CONFIRMED/)).toBeInTheDocument();
    expect(screen.getByText(/2026-12-04T07:48:22\.000Z/)).toBeInTheDocument();
  });

  it("shows a pending write-back with a retry", async () => {
    const pending: CompletionSummary = {
      ...SUMMARY,
      writeback: {
        state: "PENDING",
        confirmedAt: null,
        failureReason: "ORGATEX_UNREACHABLE",
      },
    };
    renderScreen({ client: clientAnswering({ summary: pending }) });

    await waitFor(() => {
      expect(screen.getByText("Written to OrgaTEX")).toBeInTheDocument();
    });
    expect(screen.getByText(/PENDING/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("offers no retry when the write-back is confirmed", async () => {
    // A confirmed write-back has nothing to retry, so there is no key that would do nothing.
    renderScreen();

    await waitFor(() => {
      expect(screen.getByText("Written to OrgaTEX")).toBeInTheDocument();
    });
    expect(
      screen.queryByRole("button", { name: "Retry" }),
    ).not.toBeInTheDocument();
  });

  it("keeps the summary and says the request failed when a write is refused", async () => {
    // The summary was read fine and is on the screen. Saying it could not be read would be a lie.
    const pending: CompletionSummary = {
      ...SUMMARY,
      writeback: {
        state: "PENDING",
        confirmedAt: null,
        failureReason: "ORGATEX_UNREACHABLE",
      },
    };
    const client = createFakeApiClient([
      {
        path: "/weighing-session/batches/B-24187/summary",
        method: "GET",
        body: pending,
      },
      {
        path: "/tickets/B-24187",
        method: "GET",
        body: PRINT_JOBS,
      },
      {
        path: "/writeback/batches/B-24187/retry",
        method: "POST",
        error: {
          code: "WRITEBACK_NOT_PENDING",
          message: "This batch has no pending write-back",
        },
        status: 404,
      },
    ]);
    renderScreen({ client });

    await waitFor(() => {
      expect(screen.getByText("Written to OrgaTEX")).toBeInTheDocument();
    });
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() => {
      expect(
        screen.getByText("The request did not go through. Try again."),
      ).toBeInTheDocument();
    });
    // The summary is still there: a refused write did not take the weighing away.
    expect(screen.getByText("Components weighed")).toBeInTheDocument();
    expect(screen.queryByText(/The summary could not be read/)).toBeNull();
  });

  it("retries the pending write-back when the retry is pressed", async () => {
    const pending: CompletionSummary = {
      ...SUMMARY,
      writeback: {
        state: "PENDING",
        confirmedAt: null,
        failureReason: "ORGATEX_UNREACHABLE",
      },
    };
    const client = clientAnswering({ summary: pending });
    render(
      <TextContext.Provider value={createTextReader()}>
        <CompletionScreen client={client} batchId="B-24187" />
      </TextContext.Provider>,
    );

    await waitFor(() => {
      expect(screen.getByText("Written to OrgaTEX")).toBeInTheDocument();
    });
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() => {
      expect(client.countOf("/writeback/batches/B-24187/retry")).toBe(1);
    });
    await waitFor(() => {
      expect(screen.getByText(/CONFIRMED/)).toBeInTheDocument();
    });
  });

  it("shows the ticket preview with the components and their weights", async () => {
    renderScreen();

    await waitFor(() => {
      expect(screen.getByText("Remazol Brill. Blue RSPL")).toBeInTheDocument();
    });
    expect(screen.getByText("Sodium Sulphate")).toBeInTheDocument();
    // A dye in grams and an auxiliary in kilograms, as the station's own builder writes them.
    expect(screen.getByText("1241.500 g")).toBeInTheDocument();
    expect(screen.getByText("23.980000 kg")).toBeInTheDocument();
  });

  it("shows the ticket preview's own caption", async () => {
    renderScreen();

    await waitFor(() => {
      expect(screen.getByText("Ticket preview")).toBeInTheDocument();
    });
  });

  it("shows the ticket the batch already printed, without printing it again", async () => {
    // The summary said the ticket was printed and the preview said "TICKET NOT PRINTED YET",
    // because the screen never asked what jobs the batch had. The preview is now the label that
    // was actually printed.
    renderScreen();

    await waitFor(() => {
      expect(screen.getByText("ALL WITHIN TOLERANCE")).toBeInTheDocument();
    });
    expect(screen.getByText("SO-9931")).toBeInTheDocument();
    expect(screen.getByText("JET-04")).toBeInTheDocument();
    expect(
      screen.queryByText("TICKET NOT PRINTED YET"),
    ).not.toBeInTheDocument();
  });

  it("says the ticket is not printed for a batch that never printed one", async () => {
    renderScreen({
      client: clientAnswering({
        printJobs: { batchId: "B-24187", printJobs: [] },
      }),
    });

    await waitFor(() => {
      expect(screen.getByText("TICKET NOT PRINTED YET")).toBeInTheDocument();
    });
  });

  it("shows the ticket the printer was sent when the ticket is printed", async () => {
    renderScreen();

    await waitFor(() => {
      expect(screen.getByText("Remazol Brill. Blue RSPL")).toBeInTheDocument();
    });
    await userEvent.click(screen.getByRole("button", { name: /Print ticket/ }));

    await waitFor(() => {
      expect(screen.getByText("ALL WITHIN TOLERANCE")).toBeInTheDocument();
    });
    expect(screen.getByText("SO-9931")).toBeInTheDocument();
    expect(screen.getByText("JET-04")).toBeInTheDocument();
  });

  it("shows the print's status when the ticket is printed", async () => {
    renderScreen();

    await waitFor(() => {
      expect(screen.getByText("Remazol Brill. Blue RSPL")).toBeInTheDocument();
    });
    await userEvent.click(screen.getByRole("button", { name: /Print ticket/ }));

    // The status is the one the print itself left. The summary's own row shows the print the
    // records remember, so the live status is asked for by its own class rather than by its word.
    await waitFor(() => {
      const status = document.querySelector(".completion-print-status");
      expect(status?.textContent).toContain("PRINTED");
    });
  });

  it("shows the print's failure when the printer could not print", async () => {
    renderScreen({
      client: clientAnswering({
        printResult: {
          batchId: "B-24187",
          state: "FAILED",
          idempotencyKey: "key-1",
          isReprint: false,
          failureReason: "PRINTER_UNREACHABLE",
          ticket: TICKET,
        },
      }),
    });

    await waitFor(() => {
      expect(screen.getByText("Remazol Brill. Blue RSPL")).toBeInTheDocument();
    });
    await userEvent.click(screen.getByRole("button", { name: /Print ticket/ }));

    await waitFor(() => {
      expect(screen.getByText(/NOT PRINTED/)).toBeInTheDocument();
    });
    expect(screen.getByText(/PRINTER_UNREACHABLE/)).toBeInTheDocument();
  });

  it("keeps the reprint key dead until the ticket has printed", async () => {
    // The API refuses a reprint of a batch with no printed ticket, so the key would be a key that
    // does nothing.
    renderScreen();

    await waitFor(() => {
      expect(screen.getByText("Remazol Brill. Blue RSPL")).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: "Reprint" })).toBeDisabled();

    await userEvent.click(screen.getByRole("button", { name: /Print ticket/ }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Reprint" })).toBeEnabled();
    });
  });

  it("reprints the ticket when the reprint key is pressed", async () => {
    const client = clientAnswering();
    render(
      <TextContext.Provider value={createTextReader()}>
        <CompletionScreen client={client} batchId="B-24187" />
      </TextContext.Provider>,
    );

    await waitFor(() => {
      expect(screen.getByText("Remazol Brill. Blue RSPL")).toBeInTheDocument();
    });
    await userEvent.click(screen.getByRole("button", { name: /Print ticket/ }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Reprint" })).toBeEnabled();
    });
    await userEvent.click(screen.getByRole("button", { name: "Reprint" }));

    await waitFor(() => {
      expect(client.countOf("/tickets/B-24187/reprint")).toBe(1);
    });
  });

  it("returns to the queue when the next batch is pressed", async () => {
    const asked: string[] = [];
    render(
      <TextContext.Provider value={createTextReader()}>
        <CompletionScreen
          client={clientAnswering()}
          batchId="B-24187"
          onNextBatch={() => {
            asked.push("next");
          }}
        />
      </TextContext.Provider>,
    );

    await waitFor(() => {
      expect(screen.getByText("Remazol Brill. Blue RSPL")).toBeInTheDocument();
    });
    await userEvent.click(screen.getByRole("button", { name: /Next batch/ }));

    expect(asked).toEqual(["next"]);
  });

  it("shows an error and no summary when the station cannot be reached", async () => {
    renderScreen({ client: clientAnswering({ summaryFails: true }) });

    await waitFor(() => {
      expect(
        screen.getByText(/The summary is not available/),
      ).toBeInTheDocument();
    });
    expect(screen.queryByText("Components weighed")).not.toBeInTheDocument();
    // The summary is gone. The ticket beside it is not: it is read from the batch's print jobs,
    // which is a different read, and a printed label is still a printed label.
    expect(screen.queryByText("Operator")).not.toBeInTheDocument();
    expect(screen.getByText("ALL WITHIN TOLERANCE")).toBeInTheDocument();
  });

  it("shows the error as an alert, so a screen reader says it", async () => {
    renderScreen({ client: clientAnswering({ summaryFails: true }) });

    await waitFor(() => {
      expect(screen.getByRole("alert")).toBeInTheDocument();
    });
  });

  it("carries no summary of its own", () => {
    // The story's technical note: "Nothing on this screen is static text (the mockup's is)." The
    // screen shows nothing before the API's answer arrives.
    renderScreen();

    expect(screen.queryByText("35.322 kg")).not.toBeInTheDocument();
    expect(screen.queryByText("R. Karim")).not.toBeInTheDocument();
    expect(screen.queryByText("YES")).not.toBeInTheDocument();
  });

  it("carries none of the mockup's own figures", () => {
    // The mockup writes its summary as literal text in the HTML. None of it may carry over.
    renderScreen();

    expect(screen.queryByText("6 min 41 s")).not.toBeInTheDocument();
    expect(screen.queryByText("5 of 5")).not.toBeInTheDocument();
    expect(screen.queryByText("CONFIRMED 07:48:22")).not.toBeInTheDocument();
  });

  it("has no weighing control at all", async () => {
    // The read-only guarantee is proved by construction: the screen has nothing that could weigh
    // anything. Every key on it is about the ticket or about the next batch.
    renderScreen();

    await waitFor(() => {
      expect(screen.getByText("Remazol Brill. Blue RSPL")).toBeInTheDocument();
    });
    const names = screen
      .getAllByRole("button")
      .map((button) => button.textContent?.trim() ?? "");
    expect(names).toEqual(
      expect.arrayContaining([expect.stringContaining("Print ticket")]),
    );
    expect(names).not.toContainEqual(expect.stringContaining("Confirm"));
    expect(names).not.toContainEqual(expect.stringContaining("Weigh"));
    expect(names).not.toContainEqual(expect.stringContaining("Override"));
    expect(names).not.toContainEqual(expect.stringContaining("Tare"));
  });
});
