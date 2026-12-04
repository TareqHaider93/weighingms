import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { SignedInOperator } from "../../api/auth";
import { TextContext, createTextReader } from "../../text/use-text";
import { Header } from "./Header";

const OPERATOR: SignedInOperator = {
  operatorId: "OP-1",
  name: "R. Karim",
  role: "OPERATOR",
};

/** Renders the header with the English text table. */
function renderHeader(
  props: Partial<React.ComponentProps<typeof Header>> = {},
): void {
  render(
    <TextContext.Provider value={createTextReader()}>
      <Header
        station="Station 01"
        batch={null}
        operator={OPERATOR}
        {...props}
      />
    </TextContext.Provider>,
  );
}

describe("the header", () => {
  it("shows the brand and the station", () => {
    renderHeader();

    expect(screen.getByText("WeighingMS")).toBeInTheDocument();
    // The station's name is shown in capitals, the way the mockup shows it.
    expect(screen.getByText("STATION 01")).toBeInTheDocument();
  });

  it("shows the signed-in operator", () => {
    renderHeader();

    expect(screen.getByText(/R\. Karim/)).toBeInTheDocument();
  });

  it("shows the batch, the order, the machine and the shade when a batch is open", () => {
    renderHeader({
      batch: {
        batchId: "B-24187",
        orderNumber: "SO-9931",
        machine: "JET-04",
        shade: "Teal 4C",
      },
    });

    expect(screen.getByText("B-24187")).toBeInTheDocument();
    expect(screen.getByText("SO-9931")).toBeInTheDocument();
    expect(screen.getByText("JET-04")).toBeInTheDocument();
    expect(screen.getByText("Teal 4C")).toBeInTheDocument();
  });

  it("shows the station only when no batch is selected", () => {
    renderHeader({ batch: null });

    expect(screen.getByText("STATION 01")).toBeInTheDocument();
    expect(screen.queryByText("Batch")).not.toBeInTheDocument();
    expect(screen.queryByText("Order")).not.toBeInTheDocument();
  });

  it("leaves out the batch fields the session does not know", () => {
    renderHeader({ batch: { batchId: "B-24187" } });

    expect(screen.getByText("B-24187")).toBeInTheDocument();
    expect(screen.queryByText("Order")).not.toBeInTheDocument();
    expect(screen.queryByText("Machine")).not.toBeInTheDocument();
    expect(screen.queryByText("Shade")).not.toBeInTheDocument();
  });

  it("says that nobody is signed in when there is no operator", () => {
    renderHeader({ operator: null });

    expect(screen.getByText("Not signed in")).toBeInTheDocument();
  });

  it("takes every word from the text table", () => {
    // The header's words are the table's words. A word that is not in the table would be a
    // literal in the component, and the test that scans the source for literals is the one that
    // proves there is none.
    const { container } = render(
      <TextContext.Provider value={createTextReader()}>
        <Header
          station="Station 01"
          batch={{ batchId: "B-1" }}
          operator={OPERATOR}
        />
      </TextContext.Provider>,
    );

    expect(container.textContent).toContain("Batch");
    expect(container.textContent).toContain("Operator");
  });
});
