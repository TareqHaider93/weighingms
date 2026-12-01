import { describe, expect, it } from "vitest";

import { createPinHasher } from "./pin-hasher";
import { seedOperators, TRAINING_OPERATORS } from "./seed-operators";
import { InMemoryOperatorRepository } from "./testing/in-memory-repositories";

describe("seedOperators", () => {
  it("creates the training operators with hashed PINs", async () => {
    const operators = new InMemoryOperatorRepository();
    const hasher = createPinHasher({ cost: 1024 });

    const result = await seedOperators({ operators, hasher });

    expect(result).toEqual({
      created: TRAINING_OPERATORS.length,
      skipped: 0,
    });
    for (const training of TRAINING_OPERATORS) {
      const stored = await operators.findByBadgeId(training.badgeId);
      expect(stored?.name).toBe(training.name);
      expect(stored?.active).toBe(true);
      expect(stored?.pinHash).not.toContain(training.pin);
      expect(await hasher.verify(training.pin, stored?.pinHash ?? "")).toBe(
        true,
      );
    }
  });

  it("includes one operator and one supervisor", () => {
    const roles = TRAINING_OPERATORS.map((operator) => operator.role);

    expect(roles).toContain("OPERATOR");
    expect(roles).toContain("SUPERVISOR");
  });

  it("can be run twice without creating duplicates or changing PINs", async () => {
    const operators = new InMemoryOperatorRepository();
    const hasher = createPinHasher({ cost: 1024 });
    await seedOperators({ operators, hasher });
    const before = operators.all().map((operator) => operator.pinHash);

    const second = await seedOperators({ operators, hasher });

    expect(second).toEqual({ created: 0, skipped: TRAINING_OPERATORS.length });
    expect(operators.all().map((operator) => operator.pinHash)).toEqual(before);
  });
});
