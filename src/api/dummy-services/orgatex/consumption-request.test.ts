import { describe, expect, it } from "vitest";

import { DummyError } from "../dummy-error";
import { parseConsumptionRequest } from "./consumption-request";

const CODES = ["DYE-4471", "AUX-0107"];

function validBody() {
  return {
    components: [
      { code: "DYE-4471", actual: { value: "94.2", unit: "g" } },
      { code: "AUX-0107", actual: { value: "9.621", unit: "kg" } },
    ],
  };
}

function messageOf(body: unknown): string {
  try {
    parseConsumptionRequest(body, CODES);
  } catch (error) {
    if (error instanceof DummyError) {
      expect(error.status).toBe(400);
      expect(error.code).toBe("INVALID_CONSUMPTION");
      return error.message;
    }
    throw error;
  }
  throw new Error("expected parseConsumptionRequest to throw");
}

describe("parseConsumptionRequest", () => {
  it("returns the components of a complete request in the order given", () => {
    expect(parseConsumptionRequest(validBody(), CODES)).toEqual(
      validBody().components,
    );
  });

  it("accepts the components in any order", () => {
    const body = { components: validBody().components.reverse() };

    expect(
      parseConsumptionRequest(body, CODES).map((entry) => entry.code),
    ).toEqual(["AUX-0107", "DYE-4471"]);
  });

  it.each([undefined, null, "text", 5, []])(
    "rejects the body %j that is not an object with components",
    (body) => {
      expect(messageOf(body)).toContain("components");
    },
  );

  it("rejects a components value that is not a list", () => {
    expect(messageOf({ components: "DYE-4471" })).toContain("components");
  });

  it.each([null, "DYE-4471", 7])("rejects the component entry %j", (entry) => {
    expect(messageOf({ components: [entry] })).toContain("component 1");
  });

  it.each([undefined, "", 12])("rejects the component code %j", (code) => {
    const body = validBody();
    body.components[0] = { ...body.components[0], code } as never;

    expect(messageOf(body)).toContain("code");
  });

  it.each([
    undefined,
    null,
    "94.2 g",
    { unit: "g" },
    { value: 94.2, unit: "g" },
    { value: "94.2" },
    { value: "94.2", unit: "mg" },
    { value: "-1", unit: "g" },
    { value: "1e3", unit: "g" },
    { value: "", unit: "g" },
    { value: "94.", unit: "g" },
  ])("rejects the actual quantity %j", (actual) => {
    const body = validBody();
    body.components[0] = { ...body.components[0], actual } as never;

    expect(messageOf(body)).toContain("actual");
  });

  it("rejects a component that is not in the recipe", () => {
    const body = validBody();
    body.components[1] = { ...body.components[1], code: "AUX-9999" } as never;

    expect(messageOf(body)).toContain("AUX-9999");
  });

  it("rejects a component sent twice", () => {
    const body = validBody();
    body.components[1] = { ...body.components[0] } as never;

    expect(messageOf(body)).toContain("more than once");
  });

  it("rejects a request that leaves out a recipe component", () => {
    const body = { components: validBody().components.slice(0, 1) };

    expect(messageOf(body)).toContain("AUX-0107");
  });
});
