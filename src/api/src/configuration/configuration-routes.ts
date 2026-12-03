import { AppError } from "@weighingms/shared";
import { Router } from "express";

import {
  principalOf,
  requireRole,
  requireSession,
} from "../auth/auth-middleware";
import type { AuthService } from "../auth/auth-service";
import type {
  ConfigurationService,
  ConfigurationUpdate,
  DefaultToleranceUpdate,
  RuleConfiguration,
  ScaleUpdate,
} from "./configuration-service";

const MAX_TEXT_LENGTH = 128;
const MAX_LIST_LENGTH = 10;

function validationError(field: string, reason: string): AppError {
  return new AppError("VALIDATION_ERROR", `${field} ${reason}`, {
    status: 400,
    details: { field },
  });
}

/** The object itself, after checking that it is one and holds no field we do not know. */
function readFields(
  value: unknown,
  allowed: readonly string[],
  field: string,
): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw validationError(field, "must be an object");
  }
  const fields = value as Record<string, unknown>;
  for (const key of Object.keys(fields)) {
    if (!allowed.includes(key)) {
      throw validationError(`${field}.${key}`, "is not a known field");
    }
  }
  return fields;
}

function readNumber(
  fields: Record<string, unknown>,
  key: string,
  field: string,
): number | undefined {
  const value = fields[key];
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== "number") {
    throw validationError(`${field}.${key}`, "must be a number");
  }
  return value;
}

function readText(
  fields: Record<string, unknown>,
  key: string,
  field: string,
): string | undefined {
  const value = fields[key];
  if (value === undefined) {
    return undefined;
  }
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > MAX_TEXT_LENGTH
  ) {
    throw validationError(
      `${field}.${key}`,
      `must be text of 1 to ${MAX_TEXT_LENGTH.toString()} characters`,
    );
  }
  return value;
}

function readList<T>(
  fields: Record<string, unknown>,
  key: string,
  readItem: (item: unknown, field: string) => T,
): T[] | undefined {
  const value = fields[key];
  if (value === undefined) {
    return undefined;
  }
  if (!Array.isArray(value) || value.length > MAX_LIST_LENGTH) {
    throw validationError(
      key,
      `must be a list of at most ${MAX_LIST_LENGTH.toString()} items`,
    );
  }
  return value.map((item, index) =>
    readItem(item, `${key}[${index.toString()}]`),
  );
}

function readScaleId(fields: Record<string, unknown>, field: string): string {
  const scaleId = readText(fields, "scaleId", field);
  if (scaleId === undefined) {
    throw validationError(`${field}.scaleId`, "is required");
  }
  return scaleId;
}

function readScaleUpdate(item: unknown, field: string): ScaleUpdate {
  const fields = readFields(
    item,
    ["scaleId", "name", "capacityMg", "resolutionMg", "displayDecimals"],
    field,
  );
  return {
    scaleId: readScaleId(fields, field),
    name: readText(fields, "name", field),
    capacityMg: readNumber(fields, "capacityMg", field),
    resolutionMg: readNumber(fields, "resolutionMg", field),
    displayDecimals: readNumber(fields, "displayDecimals", field),
  };
}

function readToleranceUpdate(
  item: unknown,
  field: string,
): DefaultToleranceUpdate {
  const fields = readFields(
    item,
    ["scaleId", "percentageBasisPoints", "minimumMg"],
    field,
  );
  return {
    scaleId: readScaleId(fields, field),
    percentageBasisPoints: readNumber(fields, "percentageBasisPoints", field),
    minimumMg: readNumber(fields, "minimumMg", field),
  };
}

function readUpdate(body: unknown): ConfigurationUpdate {
  const fields = readFields(
    body,
    [
      "thresholdMg",
      "approachingPercentageBasisPoints",
      "scales",
      "defaultTolerances",
    ],
    "body",
  );
  if (Object.keys(fields).length === 0) {
    throw validationError("body", "must contain at least one field to change");
  }
  return {
    thresholdMg: readNumber(fields, "thresholdMg", "body"),
    approachingPercentageBasisPoints: readNumber(
      fields,
      "approachingPercentageBasisPoints",
      "body",
    ),
    scales: readList(fields, "scales", readScaleUpdate),
    defaultTolerances: readList(
      fields,
      "defaultTolerances",
      readToleranceUpdate,
    ),
  };
}

/** The configuration as the API shows it: milligrams, basis points and ISO dates. */
export function toConfigurationView(configuration: RuleConfiguration) {
  const { scaleSelection } = configuration;
  return {
    scales: configuration.scales.map(({ profile, calibrationDueDate }) => ({
      scaleId: profile.id,
      name: profile.name,
      capacityMg: profile.capacityMg,
      resolutionMg: profile.resolutionMg,
      displayDecimals: profile.displayDecimals,
      calibrationDueDate: calibrationDueDate?.toISOString() ?? null,
    })),
    rule: {
      thresholdMg: scaleSelection.thresholdMg,
      approachingPercentageBasisPoints:
        configuration.approachingPercentageBasisPoints,
      smallScaleId: scaleSelection.atOrBelow.id,
      largeScaleId: scaleSelection.above.id,
    },
    defaultTolerances: configuration.scales.map(
      ({ profile, defaultTolerance }) => ({
        scaleId: profile.id,
        percentageBasisPoints: defaultTolerance.percentageBasisPoints,
        minimumMg: defaultTolerance.minimumMg,
      }),
    ),
  };
}

/** `GET /` for any signed-in user and `PUT /` for supervisors only. Mounted under `/config`. */
export function createConfigurationRouter({
  service,
  auth,
}: {
  service: ConfigurationService;
  auth: Pick<AuthService, "authenticate">;
}): Router {
  const router = Router();

  router.get("/", requireSession(auth), async (_req, res) => {
    res.json(toConfigurationView(await service.getRuleConfiguration()));
  });

  router.put(
    "/",
    requireSession(auth),
    requireRole("SUPERVISOR"),
    async (req, res) => {
      const update = readUpdate(req.body);
      const { operatorId } = principalOf(res);
      const saved = await service.updateConfiguration(update, { operatorId });
      res.json(toConfigurationView(saved));
    },
  );

  return router;
}
