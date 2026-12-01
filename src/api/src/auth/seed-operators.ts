import type { Role } from "./operator";
import type { OperatorRepository } from "./operator-repository";
import type { PinHasher } from "./pin-hasher";

/**
 * TRAINING CREDENTIALS. These two users exist only so the demonstration has someone to sign in as.
 * They are public, they are not secrets, and they must never be used outside this training build.
 */
export const TRAINING_OPERATORS: readonly {
  operatorId: string;
  name: string;
  badgeId: string;
  pin: string;
  role: Role;
}[] = [
  {
    operatorId: "op-training-karim",
    name: "R. Karim",
    badgeId: "B-1001",
    pin: "4821",
    role: "OPERATOR",
  },
  {
    operatorId: "op-training-ahmed",
    name: "S. Ahmed",
    badgeId: "B-9001",
    pin: "7390",
    role: "SUPERVISOR",
  },
];

/** Adds the training operators that do not exist yet. Safe to run repeatedly. */
export async function seedOperators({
  operators,
  hasher,
}: {
  operators: OperatorRepository;
  hasher: PinHasher;
}): Promise<{ created: number; skipped: number }> {
  let created = 0;
  let skipped = 0;
  for (const training of TRAINING_OPERATORS) {
    if (await operators.findByBadgeId(training.badgeId)) {
      skipped += 1;
      continue;
    }
    await operators.save({
      operatorId: training.operatorId,
      name: training.name,
      badgeId: training.badgeId,
      role: training.role,
      pinHash: await hasher.hash(training.pin),
      active: true,
    });
    created += 1;
  }
  return { created, skipped };
}
