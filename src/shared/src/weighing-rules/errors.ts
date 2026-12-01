import { AppError } from "../errors/app-error";

// Every failure in the weighing rules is an invalid input, so every error is HTTP status 400.
// Details hold only numbers and short reasons, never free text from the caller.

export function invalidQuantity(
  reason: string,
  details: Record<string, unknown> = {},
): AppError {
  return new AppError("INVALID_QUANTITY", "Not a valid quantity", {
    status: 400,
    details: { reason, ...details },
  });
}

export function invalidScaleProfile(field: string, reason: string): AppError {
  return new AppError("INVALID_SCALE_PROFILE", "Not a valid scale profile", {
    status: 400,
    details: { field, reason },
  });
}

export function invalidScaleRule(reason: string): AppError {
  return new AppError(
    "INVALID_SCALE_RULE",
    "Not a valid scale selection rule",
    {
      status: 400,
      details: { reason },
    },
  );
}

export function invalidTarget(targetMg: number): AppError {
  return new AppError("INVALID_TARGET", "A target must be more than zero", {
    status: 400,
    details: { targetMg },
  });
}

export function targetExceedsCapacity(
  targetMg: number,
  capacityMg: number,
): AppError {
  return new AppError(
    "TARGET_EXCEEDS_CAPACITY",
    "No scale can hold this target",
    {
      status: 400,
      details: { targetMg, capacityMg },
    },
  );
}
