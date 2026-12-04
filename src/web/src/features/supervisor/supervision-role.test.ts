import { describe, expect, it } from "vitest";

import type { SignedInOperator } from "../../api/auth";
import { isSupervisor, maySeeSupervisorScreens } from "./supervision-role";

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

describe("the role rule", () => {
  it("offers the screens to a supervisor", () => {
    expect(isSupervisor(SUPERVISOR)).toBe(true);
    expect(maySeeSupervisorScreens(SUPERVISOR)).toBe(true);
  });

  it("does not offer the screens to an operator", () => {
    // The story's third acceptance criterion: an operator's session is not offered the screens.
    expect(isSupervisor(OPERATOR)).toBe(false);
    expect(maySeeSupervisorScreens(OPERATOR)).toBe(false);
  });

  it("does not offer the screens to nobody", () => {
    // Nobody signed in is not a supervisor either. The screen is behind the app's own guard, so
    // this is not a state an operator can reach — but the rule says so rather than assuming it.
    expect(isSupervisor(null)).toBe(false);
    expect(maySeeSupervisorScreens(null)).toBe(false);
  });

  it("reads the role the session already holds, and nothing else", () => {
    // The rule takes the operator the session holds and compares one field of it. It has no token,
    // no store and no call of its own: there is no second auth mechanism here.
    const operator = { ...OPERATOR };
    expect(maySeeSupervisorScreens(operator)).toBe(false);

    const promoted = { ...operator, role: "SUPERVISOR" as const };
    expect(maySeeSupervisorScreens(promoted)).toBe(true);
  });
});
