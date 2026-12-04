import { quantityFromDecimal } from "@weighingms/shared";

import { orgatexResponseInvalid, orgatexUnavailable } from "./orgatex-errors";
import type { OrgatexStatusPort } from "./orgatex-status-port";
import type {
  OrgatexBatchStatus,
  OrgatexBatchSummary,
  OrgatexComponent,
  OrgatexComponentKind,
  OrgatexRecipe,
} from "./orgatex-types";
import type { OrgatexWritePort } from "./orgatex-write-port";
import type {
  OrgatexBatchState,
  OrgatexConsumption,
  OrgatexConsumptionResult,
} from "./orgatex-write-types";

/**
 * The HTTP client that speaks the OrgaTEX wire format and translates the answers into the adapter's business
 * types. This is the only module that knows the outside system exists; when the real format is known, only
 * this file changes.
 *
 * The wire format is described field by field in the translation functions below. They work on `unknown`, so a
 * wrong answer is refused rather than trusted.
 */

export interface OrgatexClientOptions {
  /** Base URL of the outside system, for example `http://localhost:4100`. */
  baseUrl: string;
  /** How long a single call may take before it is abandoned, in milliseconds. */
  timeoutMs?: number;
  /** Injected for tests; the platform `fetch` by default. */
  fetchImpl?: typeof fetch;
  /** The clock the link check reads the time from. The platform's clock by default. */
  clock?: { now(): Date };
}

const DEFAULT_TIMEOUT_MS = 5_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireString(value: unknown, field: string): string {
  if (typeof value !== "string" || value === "") {
    throw orgatexResponseInvalid(`${field} must be a non-empty string`);
  }
  return value;
}

function requireInteger(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    throw orgatexResponseInvalid(`${field} must be a whole number`);
  }
  return value;
}

/**
 * Translates one outside measurement into whole milligrams. The kernel refuses anything it cannot express
 * exactly, and it refuses unknown units — the adapter lets that refusal stand rather than rounding.
 */
function translateMeasure(measure: unknown, field: string) {
  if (!isRecord(measure)) {
    throw orgatexResponseInvalid(`${field} must be a measurement`);
  }
  const value = requireString(measure["value"], `${field}.value`);
  const unit = requireString(measure["unit"], `${field}.unit`);
  if (unit !== "g" && unit !== "kg") {
    throw orgatexResponseInvalid(`${field}.unit must be g or kg`);
  }
  try {
    return quantityFromDecimal(value, unit);
  } catch (error) {
    throw orgatexResponseInvalid(
      `${field} is not a whole number of milligrams: ${
        error instanceof Error ? error.message : "unknown reason"
      }`,
    );
  }
}

function translateComponent(
  component: unknown,
  index: number,
): OrgatexComponent {
  if (!isRecord(component)) {
    throw orgatexResponseInvalid(`components[${index}] must be an object`);
  }
  const kind = requireString(component["kind"], `components[${index}].kind`);
  if (kind !== "DYE" && kind !== "AUXILIARY") {
    throw orgatexResponseInvalid(
      `components[${index}].kind must be DYE or AUXILIARY`,
    );
  }
  return {
    position: requireInteger(
      component["position"],
      `components[${index}].position`,
    ),
    code: requireString(component["code"], `components[${index}].code`),
    name: requireString(component["name"], `components[${index}].name`),
    kind,
    target: translateMeasure(
      component["target"],
      `components[${index}].target`,
    ),
    tolerance: translateMeasure(
      component["tolerance"],
      `components[${index}].tolerance`,
    ),
    lotNumber: requireString(
      component["lotNumber"],
      `components[${index}].lotNumber`,
    ),
  };
}

/** Whether the outside system says the batch is released, and may therefore be worked on. */
function isReleased(batch: unknown): boolean {
  return isRecord(batch) && batch["status"] === "RELEASED";
}

/**
 * The outside system's status for a batch. The vocabulary is the outside system's own; the station decides what
 * it may work on, and treats a state it does not know as not selectable.
 */
function translateStatus(status: unknown): OrgatexBatchStatus {
  return requireString(status, "status");
}

function translateBatchSummary(batch: unknown): OrgatexBatchSummary {
  if (!isRecord(batch)) {
    throw orgatexResponseInvalid("a batch must be an object");
  }
  const fabric = batch["fabric"];
  if (!isRecord(fabric)) {
    throw orgatexResponseInvalid("fabric must be an object");
  }
  return {
    batchId: requireString(batch["batchId"], "batchId"),
    orderNumber: requireString(batch["orderNumber"], "orderNumber"),
    machine: requireString(batch["machine"], "machine"),
    fabricDescription: requireString(
      fabric["description"],
      "fabric.description",
    ),
    shade: requireString(batch["shade"], "shade"),
    componentCount: requireInteger(batch["componentCount"], "componentCount"),
    status: translateStatus(batch["status"]),
  };
}

function translateRecipe(recipe: unknown): OrgatexRecipe {
  if (!isRecord(recipe)) {
    throw orgatexResponseInvalid("a recipe must be an object");
  }
  const components = recipe["components"];
  if (!Array.isArray(components)) {
    throw orgatexResponseInvalid("components must be an array");
  }
  return {
    batchId: requireString(recipe["batchId"], "batchId"),
    shade: requireString(recipe["shade"], "shade"),
    components: components.map((component, index) =>
      translateComponent(component, index),
    ),
  };
}

/**
 * Writes a quantity the way the outside system expects it: exact decimal text plus a unit.
 *
 * The unit follows the kind of the component, because that is how the outside system states the
 * same quantities in its recipes: dyes in grams, auxiliaries in kilograms. The text never carries
 * more detail than a milligram.
 */
function toWireMeasure(
  milligrams: number,
  kind: OrgatexComponentKind,
): { value: string; unit: "g" | "kg" } {
  if (kind === "DYE") {
    return { value: (milligrams / 1_000).toFixed(3), unit: "g" };
  }
  return { value: (milligrams / 1_000_000).toFixed(6), unit: "kg" };
}

/** A call to the outside system: the method, the path, and optionally a body and extra headers. */
interface CallOptions {
  method: string;
  path: string;
  /** The request body, sent as JSON. */
  body?: unknown;
  /** Headers the outside system needs besides the usual ones. */
  headers?: Record<string, string>;
}

/** What the outside system answered: the body and the status it answered with. */
interface CallAnswer {
  body: unknown;
  status: number;
}

export function createOrgatexClient({
  baseUrl,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  fetchImpl = fetch,
  clock = { now: () => new Date() },
}: OrgatexClientOptions): OrgatexWritePort & OrgatexStatusPort {
  const root = baseUrl.replace(/\/+$/, "");

  async function call({
    method,
    path,
    body,
    headers = {},
  }: CallOptions): Promise<CallAnswer> {
    let response: Response;
    try {
      response = await fetchImpl(`${root}${path}`, {
        method,
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          accept: "application/json",
          ...(body === undefined ? {} : { "content-type": "application/json" }),
          ...headers,
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    } catch (error) {
      throw orgatexUnavailable(
        error instanceof Error ? error.message : "the request failed",
      );
    }
    if (!response.ok) {
      throw orgatexResponseInvalid(
        `the outside system answered with status ${response.status.toString()}`,
      );
    }
    let answer: unknown;
    try {
      answer = await response.json();
    } catch {
      throw orgatexResponseInvalid("the answer was not JSON");
    }
    return { body: answer, status: response.status };
  }

  async function get(path: string): Promise<unknown> {
    return (await call({ method: "GET", path })).body;
  }

  return {
    async getAllBatches(): Promise<OrgatexBatchSummary[]> {
      const body = await get("/api/batches");
      if (!isRecord(body)) {
        throw orgatexResponseInvalid("the answer must be an object");
      }
      const batches = body["batches"];
      if (!Array.isArray(batches)) {
        throw orgatexResponseInvalid("batches must be an array");
      }
      // Every batch is validated, so a malformed entry is refused rather than silently dropped: the station
      // never acts on half an answer.
      return batches.map((batch) => translateBatchSummary(batch));
    },

    async getReleasedBatches(): Promise<OrgatexBatchSummary[]> {
      const body = await get("/api/batches");
      if (!isRecord(body)) {
        throw orgatexResponseInvalid("the answer must be an object");
      }
      const batches = body["batches"];
      if (!Array.isArray(batches)) {
        throw orgatexResponseInvalid("batches must be an array");
      }
      // Every batch is validated before any of them is selected, so a malformed entry is refused rather than
      // silently dropped: the station never acts on half an answer.
      const translated = batches.map((batch) => ({
        released: isReleased(batch),
        summary: translateBatchSummary(batch),
      }));
      // The outside system's own status decides what the station may work on; eligibility is unit 008's job.
      return translated
        .filter((entry) => entry.released)
        .map((entry) => entry.summary);
    },

    async getRecipe(batchId: string): Promise<OrgatexRecipe> {
      const body = await get(
        `/api/batches/${encodeURIComponent(batchId)}/recipe`,
      );
      return translateRecipe(body);
    },

    async postConsumption(
      consumption: OrgatexConsumption,
    ): Promise<OrgatexConsumptionResult> {
      const answer = await call({
        method: "POST",
        path: `/api/batches/${encodeURIComponent(consumption.batchId)}/consumption`,
        // The key travels in the header, never in the body: the body describes the weighing, and
        // the key describes the posting.
        headers: { "idempotency-key": consumption.idempotencyKey },
        body: {
          components: consumption.components.map((component) => ({
            code: component.code,
            actual: toWireMeasure(component.actual, component.kind),
          })),
        },
      });
      if (!isRecord(answer.body)) {
        throw orgatexResponseInvalid("the answer must be an object");
      }
      return {
        consumptionId: requireString(
          answer.body["consumptionId"],
          "consumptionId",
        ),
        // A first posting is answered with 201 and a repeated one with 200, because the outside
        // system replayed the record it already held. The status is the only place that fact shows.
        isReplay: answer.status === 200,
      };
    },

    async updateBatchStatus(
      batchId: string,
      status: OrgatexBatchState,
    ): Promise<void> {
      await call({
        method: "PATCH",
        path: `/api/batches/${encodeURIComponent(batchId)}/status`,
        body: { status },
      });
    },

    async checkLink(): Promise<Date> {
      // The link check uses the lightest call the outside system offers. A link check with its own
      // endpoint would be a contract the training dummy does not have, and inventing one there
      // would make the training contract stop describing the real one.
      await get("/api/batches");
      // The outside system's answer carries no timestamp of its own, so the station reports the
      // moment the call came back.
      return clock.now();
    },
  };
}
