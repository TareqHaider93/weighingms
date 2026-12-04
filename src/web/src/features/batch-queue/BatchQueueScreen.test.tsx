import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import type { BatchQueueEntry, BatchSelection } from "../../api/batch-queue";
import { createFakeApiClient, createFakeTimer } from "../../test/fakes";
import { TextContext, createTextReader } from "../../text/use-text";
import { BatchQueueScreen } from "./BatchQueueScreen";

/**
 * The four seed batches, as the API sends them.
 *
 * They are stubbed into the API's route, not put into the screen. **That is the point of the whole
 * story**: the screen carries no batch data of its own, and a test that put the rows in the
 * component would be testing a screen the story forbids.
 */
const FOUR_BATCHES: BatchQueueEntry[] = [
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
  {
    batchId: "B-24190",
    orderNumber: "SO-9944",
    machine: "JET-02",
    fabricDescription: "CVC fleece",
    shade: "Navy 12",
    componentCount: 7,
    status: "RELEASED",
    selectable: true,
  },
  {
    batchId: "B-24191",
    orderNumber: "SO-9947",
    machine: "WINCH-01",
    fabricDescription: "Viscose jersey",
    shade: "Rose 08",
    componentCount: 4,
    status: "QUEUED",
    selectable: false,
    reason: "Not released",
  },
];

/**
 * A batch that has already been weighed.
 *
 * The API's own eligibility rule refuses to select it — "Already weighed" — and it is right to
 * refuse it, because nothing may be weighed from a finished batch. The batch's stored summary can
 * still be **read**, so the row stays live and opens the review.
 */
const WEIGHED_BATCH: BatchQueueEntry = {
  batchId: "B-24186",
  orderNumber: "SO-9928",
  machine: "JET-01",
  fabricDescription: "100% CTN knit",
  shade: "Teal 3C",
  componentCount: 5,
  status: "WEIGHED",
  selectable: false,
  reason: "Already weighed",
};

/** A selection, as the API answers it. */
const SELECTION: BatchSelection = {
  batch: {
    batchId: "B-24187",
    orderNumber: "SO-9931",
    machine: "JET-04",
    fabricDescription: "100% CTN knit",
    shade: "Teal 4C",
    componentCount: 5,
    status: "RELEASED",
  },
  recipe: {
    batchId: "B-24187",
    shade: "Teal 4C",
    components: [
      {
        chemicalId: "DYE-1180",
        name: "Remazol Brill. Blue RSPL",
        kind: "DYE",
        targetMg: 1_240_000,
        toleranceMg: 6_000,
        unit: "mg",
        sequence: 1,
        proposedLot: "2026-0341",
      },
    ],
  },
  selectedAt: "2026-12-04T10:12:00.000Z",
  recipeLoadedInMs: 412,
};

/** A client that answers the queue, the selection routes and the scanner. */
function clientAnswering(
  options: {
    batches?: readonly BatchQueueEntry[];
    queueFails?: boolean;
  } = {},
) {
  return createFakeApiClient([
    {
      path: "/batches",
      method: "GET",
      ...(options.queueFails === true
        ? {
            error: {
              code: "STATION_UNREACHABLE",
              message: "The station could not be reached",
              isUnreachable: true,
            },
            status: 0,
          }
        : { body: { batches: options.batches ?? FOUR_BATCHES } }),
    },
    { path: "/batches/select", method: "POST", body: SELECTION },
    { path: "/batches/select/scan", method: "POST", body: SELECTION },
    {
      path: "/scanner/scans",
      method: "GET",
      body: { scans: [], failures: [] },
    },
  ]);
}

/** Renders the screen with the English text table. */
function renderScreen(
  props: Partial<React.ComponentProps<typeof BatchQueueScreen>> = {},
) {
  return render(
    <TextContext.Provider value={createTextReader()}>
      <BatchQueueScreen client={clientAnswering()} {...props} />
    </TextContext.Provider>,
  );
}

/**
 * The path of the stylesheet, found from this file's own place.
 *
 * The path is built from the file's own directory rather than from the working directory, so the
 * sheet is found wherever the runner was started from.
 */
function stylesheetPath(): string {
  return resolve(
    dirname(fileURLToPath(import.meta.url)),
    "../../styles/app.css",
  );
}

describe("the batch queue screen", () => {
  it("shows the scan prompt, so the operator knows a card can be scanned", () => {
    renderScreen();

    expect(screen.getByText("Scan a batch card to begin")).toBeInTheDocument();
    expect(screen.getByText("Or touch a row below.")).toBeInTheDocument();
  });

  it("lists all four batches with their fields from the API", async () => {
    renderScreen();

    await waitFor(() => {
      expect(screen.getByText("B-24187")).toBeInTheDocument();
    });
    expect(screen.getByText("B-24188")).toBeInTheDocument();
    expect(screen.getByText("B-24190")).toBeInTheDocument();
    expect(screen.getByText("B-24191")).toBeInTheDocument();
    // Two of the batches share an order, so the order is counted rather than looked up once.
    expect(screen.getAllByText("SO-9931")).toHaveLength(2);
    expect(screen.getByText("SO-9944")).toBeInTheDocument();
    expect(screen.getByText("SO-9947")).toBeInTheDocument();
    expect(screen.getByText("JET-04")).toBeInTheDocument();
    expect(screen.getByText("JET-07")).toBeInTheDocument();
    expect(screen.getByText("JET-02")).toBeInTheDocument();
    expect(screen.getByText("WINCH-01")).toBeInTheDocument();
    expect(screen.getAllByText("100% CTN knit")).toHaveLength(2);
    expect(screen.getAllByText("Teal 4C")).toHaveLength(2);
    expect(screen.getByText("CVC fleece")).toBeInTheDocument();
    expect(screen.getByText("Navy 12")).toBeInTheDocument();
    expect(screen.getByText("Viscose jersey")).toBeInTheDocument();
    expect(screen.getByText("Rose 08")).toBeInTheDocument();
  });

  it("shows the component count of every batch", async () => {
    renderScreen();

    await waitFor(() => {
      expect(screen.getByText("B-24190")).toBeInTheDocument();
    });
    const row = screen.getByText("B-24190").closest("tr");
    expect(row).not.toBeNull();
    expect(within(row as HTMLElement).getByText("7")).toBeInTheDocument();
  });

  it("shows the column names", async () => {
    renderScreen();

    await waitFor(() => {
      expect(screen.getByText("B-24187")).toBeInTheDocument();
    });
    // The names are the column headers, in the order the API's fields are read.
    const headers = screen
      .getAllByRole("columnheader")
      .map((head) => head.textContent);
    expect(headers).toEqual([
      "Batch",
      "Order",
      "Machine",
      "Fabric / lot",
      "Shade",
      "Comp.",
      "Status",
    ]);
  });

  it("shows the status of every batch as a word, from the text table", async () => {
    renderScreen();

    await waitFor(() => {
      expect(screen.getByText("B-24187")).toBeInTheDocument();
    });
    // Two of the batches are released and two are queued, so each word is counted.
    expect(screen.getAllByText("Released")).toHaveLength(2);
    expect(screen.getAllByText("Queued")).toHaveLength(2);
  });

  it("disables a queued row, so it cannot be touched", async () => {
    renderScreen();

    await waitFor(() => {
      expect(screen.getByText("B-24188")).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: "B-24188" })).toBeDisabled();
  });

  it("shows the reason on the disabled row, in words", async () => {
    renderScreen();

    await waitFor(() => {
      expect(screen.getByText("B-24188")).toBeInTheDocument();
    });
    // The reason is written on the row, not hidden in a tooltip: a `title` attribute is invisible
    // on a touch terminal. Both queued batches carry the same reason, so the row is asked.
    const row = screen.getByText("B-24188").closest("tr");
    expect(row).not.toBeNull();
    expect(
      within(row as HTMLElement).getByText("Not released"),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Not released")).toHaveLength(2);
  });

  it("does nothing when a disabled row is touched", async () => {
    const client = clientAnswering();
    render(
      <TextContext.Provider value={createTextReader()}>
        <BatchQueueScreen client={client} />
      </TextContext.Provider>,
    );

    await waitFor(() => {
      expect(screen.getByText("B-24188")).toBeInTheDocument();
    });
    await userEvent.click(screen.getByRole("button", { name: "B-24188" }));

    expect(client.countOf("/batches/select")).toBe(0);
  });

  it("leaves a released row live", async () => {
    renderScreen();

    await waitFor(() => {
      expect(screen.getByText("B-24187")).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: "B-24187" })).toBeEnabled();
  });

  it("selects a batch when its row is touched, and hands it on", async () => {
    const client = clientAnswering();
    const chosen: BatchSelection[] = [];
    render(
      <TextContext.Provider value={createTextReader()}>
        <BatchQueueScreen
          client={client}
          onSelected={(selection) => {
            chosen.push(selection);
          }}
        />
      </TextContext.Provider>,
    );

    await waitFor(() => {
      expect(screen.getByText("B-24187")).toBeInTheDocument();
    });
    await userEvent.click(screen.getByRole("button", { name: "B-24187" }));

    await waitFor(() => {
      expect(chosen).toHaveLength(1);
    });
    expect(client.calls).toContainEqual({
      method: "POST",
      path: "/batches/select",
      body: { batchId: "B-24187" },
    });
    expect(chosen[0]?.recipe.components).toHaveLength(1);
  });

  it("selects the batch a scanned card names", async () => {
    const client = createFakeApiClient([
      { path: "/batches", method: "GET", body: { batches: FOUR_BATCHES } },
      { path: "/batches/select", method: "POST", body: SELECTION },
      { path: "/batches/select/scan", method: "POST", body: SELECTION },
      {
        path: "/scanner/scans",
        method: "GET",
        body: {
          scans: [
            {
              eventId: "evt-1",
              type: "BATCH_CARD",
              code: "B-24187",
              scannedAt: "2026-12-04T10:12:00.000Z",
            },
          ],
          failures: [],
        },
      },
    ]);
    const chosen: BatchSelection[] = [];
    const timer = createFakeTimer();
    render(
      <TextContext.Provider value={createTextReader()}>
        <BatchQueueScreen
          client={client}
          timer={timer}
          onSelected={(selection) => {
            chosen.push(selection);
          }}
        />
      </TextContext.Provider>,
    );

    await waitFor(() => {
      expect(screen.getByText("B-24187")).toBeInTheDocument();
    });
    timer.tick();

    await waitFor(() => {
      expect(chosen).toHaveLength(1);
    });
    expect(client.calls).toContainEqual({
      method: "POST",
      path: "/batches/select/scan",
      body: { code: "B-24187" },
    });
  });

  it("shows an error and no rows when the station cannot be reached", async () => {
    renderScreen({ client: clientAnswering({ queueFails: true }) });

    await waitFor(() => {
      expect(
        screen.getByText(/The batch queue is not available/),
      ).toBeInTheDocument();
    });
    expect(screen.queryByText("B-24187")).not.toBeInTheDocument();
  });

  it("shows the empty state when the outside system knows no work", async () => {
    renderScreen({ client: clientAnswering({ batches: [] }) });

    await waitFor(() => {
      expect(screen.getByText("There is no work waiting.")).toBeInTheDocument();
    });
  });

  it("reads the queue again when the operator asks for a refresh", async () => {
    const client = clientAnswering();
    render(
      <TextContext.Provider value={createTextReader()}>
        <BatchQueueScreen client={client} />
      </TextContext.Provider>,
    );

    await waitFor(() => {
      expect(screen.getByText("B-24187")).toBeInTheDocument();
    });
    await userEvent.click(
      screen.getByRole("button", { name: "Refresh queue" }),
    );

    await waitFor(() => {
      expect(client.countOf("/batches")).toBe(2);
    });
  });

  it("shows the error as an alert, so a screen reader says it", async () => {
    renderScreen({ client: clientAnswering({ queueFails: true }) });

    await waitFor(() => {
      expect(screen.getByRole("alert")).toBeInTheDocument();
    });
  });

  it("carries no batch data of its own", () => {
    // The story's technical note: "No `const batches = [...]` anywhere in the UI." The rows are
    // read from the API, and the screen says so by showing nothing before the answer arrives.
    renderScreen();

    expect(screen.queryByText("B-24187")).not.toBeInTheDocument();
    expect(screen.queryByText("B-24188")).not.toBeInTheDocument();
  });

  it("hides the table's caption from the operator but keeps it for a screen reader", async () => {
    renderScreen();

    await waitFor(() => {
      expect(screen.getByText("B-24187")).toBeInTheDocument();
    });
    const caption = screen.getByText("Batches the station may work on");
    expect(caption).toBeInTheDocument();
    expect(caption).toHaveClass("visually-hidden");
  });

  it("gives the row's button a touch target of its own", async () => {
    renderScreen();

    await waitFor(() => {
      expect(screen.getByText("B-24187")).toBeInTheDocument();
    });
    // The button carries the class the stylesheet gives a touch target.
    expect(screen.getByRole("button", { name: "B-24187" })).toHaveClass(
      "queue-pick",
    );
  });

  it("gives the touch target a height a gloved hand can hit", () => {
    // The size lives in the stylesheet, and jsdom does not read stylesheets, so the rule is read
    // from the sheet itself: the button has the class, and the class has the height.
    //
    // **The rule is the station's touch-target minimum** — 15 mm, or 57 px, whichever is larger.
    // Bolt 031 raised this row's minimum from the 44 px it had to the station-wide rule, so the
    // assertion is on the rule rather than on one literal: a row that was ever made shorter than
    // the rule would fail this test.
    const sheet = readFileSync(stylesheetPath(), "utf8");
    const rule = sheet.slice(sheet.indexOf(".queue-pick {"));
    const body = rule.slice(0, rule.indexOf("}"));

    expect(body).toContain(
      "min-height: max(var(--touch-target-min), var(--touch-target-px))",
    );
    expect(sheet).toContain("--touch-target-min: 15mm");
    expect(sheet).toContain("--touch-target-px: 57px");
  });

  it("keeps a weighed row live, so its stored summary can be read", async () => {
    // The API refuses to select a weighed batch, and it is right to. But the batch's summary can
    // still be opened for a review, so the row is not dead.
    renderScreen({
      client: clientAnswering({
        batches: [...FOUR_BATCHES, WEIGHED_BATCH],
      }),
    });

    await waitFor(() => {
      expect(screen.getByText("B-24186")).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: "B-24186" })).toBeEnabled();
  });

  it("says that a weighed row can be reviewed", async () => {
    renderScreen({
      client: clientAnswering({
        batches: [...FOUR_BATCHES, WEIGHED_BATCH],
      }),
    });

    await waitFor(() => {
      expect(screen.getByText("B-24186")).toBeInTheDocument();
    });
    expect(screen.getByText("Tap to review")).toBeInTheDocument();
  });

  it("keeps the API's own reason on a weighed row", async () => {
    renderScreen({
      client: clientAnswering({
        batches: [...FOUR_BATCHES, WEIGHED_BATCH],
      }),
    });

    await waitFor(() => {
      expect(screen.getByText("B-24186")).toBeInTheDocument();
    });
    const row = screen.getByText("B-24186").closest("tr");
    expect(row).not.toBeNull();
    expect(
      within(row as HTMLElement).getByText("Already weighed"),
    ).toBeInTheDocument();
  });

  it("opens a weighed batch for a review, and selects nothing", async () => {
    // The review is a **read**: it does not go through the selection route, because the API
    // refuses to select a batch that has already been weighed.
    const client = clientAnswering({
      batches: [...FOUR_BATCHES, WEIGHED_BATCH],
    });
    const reviewed: string[] = [];
    render(
      <TextContext.Provider value={createTextReader()}>
        <BatchQueueScreen
          client={client}
          onReview={(batchId) => {
            reviewed.push(batchId);
          }}
        />
      </TextContext.Provider>,
    );

    await waitFor(() => {
      expect(screen.getByText("B-24186")).toBeInTheDocument();
    });
    await userEvent.click(screen.getByRole("button", { name: "B-24186" }));

    await waitFor(() => {
      expect(reviewed).toEqual(["B-24186"]);
    });
    expect(client.countOf("/batches/select")).toBe(0);
    expect(client.countOf("/batches/select/scan")).toBe(0);
  });

  it("still selects a batch that may be started", async () => {
    // The review is **added** to the queue's behaviour and does not replace it.
    const client = clientAnswering();
    const reviewed: string[] = [];
    const chosen: BatchSelection[] = [];
    render(
      <TextContext.Provider value={createTextReader()}>
        <BatchQueueScreen
          client={client}
          onSelected={(selection) => {
            chosen.push(selection);
          }}
          onReview={(batchId) => {
            reviewed.push(batchId);
          }}
        />
      </TextContext.Provider>,
    );

    await waitFor(() => {
      expect(screen.getByText("B-24187")).toBeInTheDocument();
    });
    await userEvent.click(screen.getByRole("button", { name: "B-24187" }));

    await waitFor(() => {
      expect(chosen).toHaveLength(1);
    });
    expect(reviewed).toEqual([]);
  });
});
