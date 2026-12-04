import { DummyError } from "../dummy-error";

/**
 * The dummies a fault can be injected on. One target per dummy, so the presenter can make each of
 * them unavailable in turn and show each failure in turn.
 */
export const FAULT_TARGETS = [
  "scale",
  "orgatex",
  "scanner",
  "printer",
] as const;

export type FaultTarget = (typeof FAULT_TARGETS)[number];

/** True when the value names a dummy the presenter can fault. */
export function isFaultTarget(value: string): value is FaultTarget {
  return (FAULT_TARGETS as readonly string[]).includes(value);
}

/** A fault to inject: which dummy, why it is down, and what the dummy would say. */
export interface FaultRequest {
  target: FaultTarget;
  /** A short machine-readable cause, so a test or a later adapter can tell why a dummy is down. */
  kind: string;
  /** What the dummy would say if it were asked why it is unavailable. */
  message: string;
}

/** The kind a fault gets when the caller does not name one. */
export const DEFAULT_FAULT_KIND = "DEVICE_UNAVAILABLE";

/** What each dummy says when it is simply unavailable and no other cause was given. */
const DEFAULT_FAULT_MESSAGES: Readonly<Record<FaultTarget, string>> = {
  scale: "The scale is unavailable",
  orgatex: "The OrgaTEX is unavailable",
  scanner: "The scanner is unavailable",
  printer: "The printer is unavailable",
};

function invalid(message: string): DummyError {
  return new DummyError(400, "INVALID_FAULT", message);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/**
 * Reads the body of a fault request. The kind and the message are optional: the shortest useful
 * call names the target alone, and the presenter gets a sensible cause for free.
 */
export function parseFaultRequest(body: unknown): FaultRequest {
  if (!isRecord(body)) {
    throw invalid("The request body must be an object");
  }

  const target = body["target"];
  if (typeof target !== "string" || !isFaultTarget(target)) {
    throw invalid(`The target must be one of: ${FAULT_TARGETS.join(", ")}`);
  }

  const kind = body["kind"];
  if (kind !== undefined && (typeof kind !== "string" || kind.trim() === "")) {
    throw invalid("The kind must be a short machine-readable cause");
  }

  const message = body["message"];
  if (
    message !== undefined &&
    (typeof message !== "string" || message.trim() === "")
  ) {
    throw invalid("The message must say why the dummy is unavailable");
  }

  return {
    target,
    kind: typeof kind === "string" ? kind.trim() : DEFAULT_FAULT_KIND,
    message:
      typeof message === "string"
        ? message.trim()
        : DEFAULT_FAULT_MESSAGES[target],
  };
}

/** Reads a target out of a request path. */
export function parseFaultTarget(value: string): FaultTarget {
  if (!isFaultTarget(value)) {
    throw invalid(`The target must be one of: ${FAULT_TARGETS.join(", ")}`);
  }
  return value;
}
