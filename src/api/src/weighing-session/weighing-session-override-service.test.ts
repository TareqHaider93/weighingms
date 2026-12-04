import {
  AppError,
  createScaleProfile,
  createScaleSelectionRule,
  quantityFromMilligrams,
} from "@weighingms/shared";
import { describe, expect, it } from "vitest";

import type { AuditEvent } from "../audit/audit-event";
import type { AuditService } from "../audit/audit-service";
import type { BatchQueueService } from "../batches/batch-queue-service";
import type { RuleConfiguration } from "../configuration/configuration-service";
import type { ContainerService } from "../containers/container-service";
import type { OrgatexPort } from "../orgatex/orgatex-port";
import type { OrgatexWritePort } from "../orgatex/orgatex-write-port";
import type {
  OrgatexBatchSummary,
  OrgatexRecipe,
} from "../orgatex/orgatex-types";
import type { ConfirmationGate } from "../scales/confirmation-gate";
import type { ScaleService } from "../scales/scale-service";
import type {
  SupervisorAuthorization,
  SupervisorAuthorizer,
} from "../auth/supervisor-authorization";

import { InMemoryWeighingRecordRepository } from "./testing/in-memory-weighing-record-repository";
import { InMemoryWeighingSessionRepository } from "./testing/in-memory-weighing-session-repository";
import type { SessionRepository } from "./session-repository";
import type { WeighingRecordRepository } from "./weighing-record-repository";
import {
  createWeighingSessionService,
  type SessionActor,
} from "./weighing-session-service";

const ACTOR: SessionActor = { operatorId: "op-1", operatorName: "R. Karim" };
const OTHER: SessionActor = { operatorId: "op-2", operatorName: "S. Rahman" };

const PRECISION = createScaleProfile({
  id: "precision",
  name: "Precision Scale",
  capacityMg: 3_000_000,
  resolutionMg: 100,
  displayDecimals: 4,
});

const HEAVY_DUTY = createScaleProfile({
  id: "heavy-duty",
  name: "Heavy-Duty Scale",
  capacityMg: 32_000_000,
  resolutionMg: 1000,
  displayDecimals: 3,
});

function batch(): OrgatexBatchSummary {
  return {
    batchId: "B-24187",
    orderNumber: "SO-9931",
    machine: "JET-04",
    fabricDescription: "100% CTN knit",
    shade: "Teal 4C",
    componentCount: 1,
    status: "RELEASED",
  };
}

/** Yellow RGB: 94.0 g ± 0.5 g, so the band is 93 500 mg to 94 500 mg. */
function recipe(): OrgatexRecipe {
  return {
    batchId: "B-24187",
    shade: "Teal 4C",
    components: [
      {
        position: 1,
        code: "DYE-4471",
        name: "Remazol Yellow RGB",
        kind: "DYE",
        target: quantityFromMilligrams(94_000),
        tolerance: quantityFromMilligrams(500),
        lotNumber: "2026-0387",
      },
    ],
  };
}

function configuration(): RuleConfiguration {
  return {
    scaleSelection: createScaleSelectionRule({
      thresholdMg: 3_000_000,
      atOrBelow: PRECISION,
      above: HEAVY_DUTY,
    }),
    approachingPercentageBasisPoints: 1000,
    scales: [],
  };
}

interface Harness {
  service: ReturnType<typeof createWeighingSessionService>;
  sessions: InMemoryWeighingSessionRepository;
  /** The weighing records the service wrote, in order. */
  records: InMemoryWeighingRecordRepository;
  /** The audit events the service wrote, in order. */
  events: AuditEvent[];
  /** The badges and PINs the authoriser was asked about, in order. */
  authorisations: { badgeId: string; pin: string }[];
  /** The order the two stores were written in, for ADR-4's rule. */
  writes: string[];
}

function harness(
  options: {
    /** What the scale unit's gate answers. */
    scaleGate?: ConfirmationGate;
    /** What the supervisor authoriser answers. */
    authorization?: SupervisorAuthorization;
    /** The refusal the supervisor authoriser raises, when it refuses. */
    authorizationFailure?: AppError;
    /** Whether the audit service fails to write. */
    auditFails?: boolean;
    /** Whether the station has an authoriser at all. */
    withoutAuthorizer?: boolean;
  } = {},
): Harness {
  const sessions = new InMemoryWeighingSessionRepository();
  const recordStore = new InMemoryWeighingRecordRepository();
  const events: AuditEvent[] = [];
  const authorisations: { badgeId: string; pin: string }[] = [];
  const writes: string[] = [];

  const orgatex: OrgatexPort = {
    async getAllBatches() {
      return [batch()];
    },
    async getReleasedBatches() {
      return [batch()];
    },
    async getRecipe() {
      return recipe();
    },
  };
  const orgatexWrite: Pick<OrgatexWritePort, "updateBatchStatus"> = {
    async updateBatchStatus() {
      // The status request is not this harness's business.
    },
  };
  const queue: Pick<BatchQueueService, "assertStartable"> = {
    async assertStartable() {
      // The batch is eligible in this harness.
    },
  };
  const containerService: Pick<ContainerService, "lookup"> = {
    async lookup() {
      return {
        containerId: "C-12",
        type: "BUCKET" as const,
        tag: "CT-C-12",
        tareMg: quantityFromMilligrams(214_000),
      };
    },
  };
  const scaleService: Pick<
    ScaleService,
    "getConfirmationGate" | "attemptConfirmation"
  > = {
    async getConfirmationGate(scaleId: string) {
      return (
        options.scaleGate ?? {
          scaleId,
          canConfirm: true,
          reasons: [],
          message: "",
          scaleName: "Precision Scale",
        }
      );
    },
    async attemptConfirmation(scaleId: string) {
      return (
        options.scaleGate ?? {
          scaleId,
          canConfirm: true,
          reasons: [],
          message: "",
          scaleName: "Precision Scale",
        }
      );
    },
  };

  const authorizer: SupervisorAuthorizer = {
    async authorizeSupervisor(badgeId: string, pin: string) {
      authorisations.push({ badgeId, pin });
      if (options.authorizationFailure) {
        throw options.authorizationFailure;
      }
      return (
        options.authorization ?? {
          supervisorId: "sup-1",
          name: "S. Rahman",
          authorizedAt: new Date("2026-12-04T09:30:00.000Z"),
        }
      );
    },
  };

  const audit: AuditService = {
    async record(input) {
      if (options.auditFails) {
        throw new AppError(
          "AUDIT_WRITE_FAILED",
          "The audit event could not be written",
          { status: 503 },
        );
      }
      const event: AuditEvent = {
        eventId: `event-${String(events.length + 1)}`,
        type: input.type,
        actorId: input.actorId,
        ...(input.sessionId === undefined
          ? {}
          : { sessionId: input.sessionId }),
        detail: input.detail,
        occurredAt: new Date("2026-12-04T09:30:00.000Z"),
      };
      events.push(event);
      return event;
    },
    async query() {
      return [...events].reverse();
    },
  };

  // The two stores are wrapped so the **order** of the two writes is visible, which is what
  // ADR-4's rule is about.
  const observedRecords: WeighingRecordRepository = {
    async append(record) {
      writes.push("record");
      await recordStore.append(record);
    },
    findById: (recordId) => recordStore.findById(recordId),
    findBySessionId: (sessionId) => recordStore.findBySessionId(sessionId),
    findByBatchId: (batchId) => recordStore.findByBatchId(batchId),
    findBySessionAndChemicalId: (sessionId, chemicalId) =>
      recordStore.findBySessionAndChemicalId(sessionId, chemicalId),
    findWithinRange: (from, to) => recordStore.findWithinRange(from, to),
  };

  const observedSessions: SessionRepository = {
    findOpenByBatchId: (batchId) => sessions.findOpenByBatchId(batchId),
    findById: (sessionId) => sessions.findById(sessionId),
    async save(session) {
      writes.push("session");
      await sessions.save(session);
    },
  };

  const dependencies = {
    sessions: observedSessions,
    records: observedRecords,
    orgatex,
    orgatexWrite,
    queue,
    clock: { now: () => Date.parse("2026-12-04T09:00:00.000Z") },
    newSessionId: () => "session-1",
    containers: containerService,
    scales: scaleService,
    configuration: {
      async getRuleConfiguration() {
        return configuration();
      },
    },
    audit,
  };

  const service = options.withoutAuthorizer
    ? createWeighingSessionService(dependencies)
    : createWeighingSessionService({
        ...dependencies,
        supervisorAuthorizer: authorizer,
      });

  return {
    service,
    sessions,
    records: recordStore,
    events,
    authorisations,
    writes,
  };
}

/** A session with the component active and every precondition established. */
async function ready(service: Harness["service"]): Promise<void> {
  await service.startSession("B-24187", ACTOR);
  await service.selectComponent("session-1", "DYE-4471", ACTOR);
  await service.verifyIdentity("session-1", "DYE-4471", "DYE-4471", ACTOR);
  await service.confirmLot("session-1", "DYE-4471", "2026-0387", ACTOR);
  await service.confirmContainer("session-1", "DYE-4471", "C-12", ACTOR);
}

const OVERRIDE = {
  badgeId: "B-2001",
  pin: "7391",
  reason: "Customer approved the short weight",
  netMg: 92_000,
};

describe("the supervisor override", () => {
  it("is accepted for a valid supervisor PIN and a reason", async () => {
    const { service } = harness();
    await ready(service);

    const outcome = await service.overrideWeighing(
      "session-1",
      "DYE-4471",
      OVERRIDE,
      ACTOR,
    );

    expect(outcome.accepted).toBe(true);
    expect(outcome.result).toBe("OVERRIDDEN");
  });

  it("puts the component in the state OVERRIDDEN", async () => {
    const { service, sessions } = harness();
    await ready(service);

    await service.overrideWeighing("session-1", "DYE-4471", OVERRIDE, ACTOR);

    const stored = await sessions.findById("session-1");
    expect(stored?.components[0]?.state).toBe("OVERRIDDEN");
  });

  it("stores the supervisor, the reason, the time and the reading", async () => {
    const { service, sessions } = harness();
    await ready(service);

    await service.overrideWeighing("session-1", "DYE-4471", OVERRIDE, ACTOR);

    const stored = await sessions.findById("session-1");
    expect(stored?.components[0]?.override).toEqual({
      supervisorId: "sup-1",
      supervisorName: "S. Rahman",
      reason: "Customer approved the short weight",
      authorizedAt: "2026-12-04T09:30:00.000Z",
      netMg: 92_000,
    });
  });

  it("reports the classification of the authorised reading", async () => {
    const { service } = harness();
    await ready(service);

    const outcome = await service.overrideWeighing(
      "session-1",
      "DYE-4471",
      OVERRIDE,
      ACTOR,
    );

    expect(outcome.classification).toBe("UNDER");
  });

  it("is refused for an operator's PIN and changes nothing", async () => {
    const { service, sessions } = harness({
      authorizationFailure: new AppError(
        "SUPERVISOR_AUTHORIZATION_REFUSED",
        "Supervisor badge or PIN is not valid",
        { status: 403 },
      ),
    });
    await ready(service);

    await expect(
      service.overrideWeighing("session-1", "DYE-4471", OVERRIDE, ACTOR),
    ).rejects.toThrow(AppError);

    const stored = await sessions.findById("session-1");
    expect(stored?.components[0]?.state).toBe("ACTIVE");
    expect(stored?.components[0]?.override).toBeNull();
  });

  it("is refused for an empty reason and changes nothing", async () => {
    const { service, sessions } = harness();
    await ready(service);

    await expect(
      service.overrideWeighing(
        "session-1",
        "DYE-4471",
        { ...OVERRIDE, reason: "   " },
        ACTOR,
      ),
    ).rejects.toThrow(AppError);

    const stored = await sessions.findById("session-1");
    expect(stored?.components[0]?.state).toBe("ACTIVE");
    expect(stored?.components[0]?.override).toBeNull();
  });

  it("is refused for a reading within the tolerance", async () => {
    const { service } = harness();
    await ready(service);

    await expect(
      service.overrideWeighing(
        "session-1",
        "DYE-4471",
        { ...OVERRIDE, netMg: 94_000 },
        ACTOR,
      ),
    ).rejects.toThrow(AppError);
  });

  it("is refused when the identity has not been verified", async () => {
    const { service } = harness();
    await service.startSession("B-24187", ACTOR);
    await service.selectComponent("session-1", "DYE-4471", ACTOR);

    await expect(
      service.overrideWeighing("session-1", "DYE-4471", OVERRIDE, ACTOR),
    ).rejects.toThrow(AppError);
  });

  it("is refused when the scale is not answering", async () => {
    const { service } = harness({
      scaleGate: {
        scaleId: "precision",
        canConfirm: false,
        reasons: ["SCALE_UNAVAILABLE"],
        message: "The scale is not available.",
        scaleName: "Precision Scale",
      },
    });
    await ready(service);

    await expect(
      service.overrideWeighing("session-1", "DYE-4471", OVERRIDE, ACTOR),
    ).rejects.toThrow(AppError);
  });

  it("is refused for another operator's session", async () => {
    const { service } = harness();
    await ready(service);

    await expect(
      service.overrideWeighing("session-1", "DYE-4471", OVERRIDE, OTHER),
    ).rejects.toThrow(AppError);
  });

  it("is refused for a component that is not the active one", async () => {
    const { service } = harness();
    await ready(service);

    await expect(
      service.overrideWeighing("session-1", "DYE-1180", OVERRIDE, ACTOR),
    ).rejects.toThrow(AppError);
  });

  it("is refused when the station has no supervisor authoriser", async () => {
    const { service } = harness({ withoutAuthorizer: true });
    await ready(service);

    await expect(
      service.overrideWeighing("session-1", "DYE-4471", OVERRIDE, ACTOR),
    ).rejects.toThrow(AppError);
  });

  it("asks the authoriser about the badge and the PIN", async () => {
    const { service, authorisations } = harness();
    await ready(service);

    await service.overrideWeighing("session-1", "DYE-4471", OVERRIDE, ACTOR);

    expect(authorisations).toEqual([{ badgeId: "B-2001", pin: "7391" }]);
  });
});

describe("the weighing record an override writes", () => {
  it("is written", async () => {
    // The summary is a read model over the stored records, so an overridden weighing that wrote
    // no record would be invisible in it. ADR-1 and ADR-2 of bolt 026 close that gap.
    const { service, records } = harness();
    await ready(service);

    await service.overrideWeighing("session-1", "DYE-4471", OVERRIDE, ACTOR);

    expect(records.all()).toHaveLength(1);
  });

  it("carries the authorised reading as its actual weight", async () => {
    const { service, records } = harness();
    await ready(service);

    await service.overrideWeighing("session-1", "DYE-4471", OVERRIDE, ACTOR);

    expect(records.all()[0]?.actualMg).toBe(92_000);
  });

  it("keeps the result a measurement of where the weight fell", async () => {
    // The reading was short, so the measurement is `UNDER`. The decision is not a fourth
    // measurement: it is in the record's own `override` field.
    const { service, records } = harness();
    await ready(service);

    await service.overrideWeighing("session-1", "DYE-4471", OVERRIDE, ACTOR);

    expect(records.all()[0]?.result).toBe("UNDER");
  });

  it("carries the supervisor, the reason and the time", async () => {
    const { service, records } = harness();
    await ready(service);

    await service.overrideWeighing("session-1", "DYE-4471", OVERRIDE, ACTOR);

    expect(records.all()[0]?.override).toEqual({
      supervisorId: "sup-1",
      supervisorName: "S. Rahman",
      reason: "Customer approved the short weight",
      authorizedAt: "2026-12-04T09:30:00.000Z",
    });
  });

  it("does not carry the authorised reading a second time", async () => {
    // The reading is already on the record as `actualMg` and its classification is the `result`.
    const { service, records } = harness();
    await ready(service);

    await service.overrideWeighing("session-1", "DYE-4471", OVERRIDE, ACTOR);

    expect(Object.keys(records.all()[0]?.override ?? {})).toEqual([
      "supervisorId",
      "supervisorName",
      "reason",
      "authorizedAt",
    ]);
  });

  it("is written before the session is told the component is overridden", async () => {
    // ADR-4's order: the record first and the session second, so an `OVERRIDDEN` component always
    // has a record behind it.
    const { service, writes } = harness();
    await ready(service);
    writes.length = 0;

    await service.overrideWeighing("session-1", "DYE-4471", OVERRIDE, ACTOR);

    expect(writes).toEqual(["record", "session"]);
  });

  it("gives the component the record's id", async () => {
    const { service, sessions, records } = harness();
    await ready(service);

    await service.overrideWeighing("session-1", "DYE-4471", OVERRIDE, ACTOR);

    const stored = await sessions.findById("session-1");
    expect(stored?.components[0]?.recordId).toBe(records.all()[0]?.recordId);
  });

  it("is not written for a refused attempt", async () => {
    const { service, records } = harness({
      authorizationFailure: new AppError(
        "SUPERVISOR_AUTHORIZATION_REFUSED",
        "Supervisor badge or PIN is not valid",
        { status: 403 },
      ),
    });
    await ready(service);

    await expect(
      service.overrideWeighing("session-1", "DYE-4471", OVERRIDE, ACTOR),
    ).rejects.toThrow(AppError);

    expect(records.all()).toHaveLength(0);
  });
});

describe("the OVERRIDE audit event", () => {
  it("is written when the override is accepted", async () => {
    const { service, events } = harness();
    await ready(service);

    await service.overrideWeighing("session-1", "DYE-4471", OVERRIDE, ACTOR);

    expect(events).toHaveLength(1);
    expect(events[0]?.type).toBe("OVERRIDE");
  });

  it("names the supervisor as the actor", async () => {
    const { service, events } = harness();
    await ready(service);

    await service.overrideWeighing("session-1", "DYE-4471", OVERRIDE, ACTOR);

    expect(events[0]?.actorId).toBe("sup-1");
  });

  it("carries the session", async () => {
    const { service, events } = harness();
    await ready(service);

    await service.overrideWeighing("session-1", "DYE-4471", OVERRIDE, ACTOR);

    expect(events[0]?.sessionId).toBe("session-1");
  });

  it("carries the chemical, the reading, the reason and the time", async () => {
    const { service, events } = harness();
    await ready(service);

    await service.overrideWeighing("session-1", "DYE-4471", OVERRIDE, ACTOR);

    expect(events[0]?.detail).toEqual({
      chemicalId: "DYE-4471",
      netMg: 92_000,
      reason: "Customer approved the short weight",
      authorizedAt: "2026-12-04T09:30:00.000Z",
      supervisorName: "S. Rahman",
    });
  });

  it("never carries the PIN", async () => {
    const { service, events } = harness();
    await ready(service);

    await service.overrideWeighing("session-1", "DYE-4471", OVERRIDE, ACTOR);

    expect(JSON.stringify(events[0]?.detail)).not.toContain("7391");
  });

  it("is not written for a refused attempt", async () => {
    const { service, events } = harness({
      authorizationFailure: new AppError(
        "SUPERVISOR_AUTHORIZATION_REFUSED",
        "Supervisor badge or PIN is not valid",
        { status: 403 },
      ),
    });
    await ready(service);

    await expect(
      service.overrideWeighing("session-1", "DYE-4471", OVERRIDE, ACTOR),
    ).rejects.toThrow(AppError);

    expect(events).toHaveLength(0);
  });

  it("is not written for a refused gate", async () => {
    const { service, events } = harness();
    await ready(service);

    await expect(
      service.overrideWeighing(
        "session-1",
        "DYE-4471",
        { ...OVERRIDE, netMg: 94_000 },
        ACTOR,
      ),
    ).rejects.toThrow(AppError);

    expect(events).toHaveLength(0);
  });

  it("fails the override when it cannot be written", async () => {
    const { service } = harness({ auditFails: true });
    await ready(service);

    await expect(
      service.overrideWeighing("session-1", "DYE-4471", OVERRIDE, ACTOR),
    ).rejects.toThrow(AppError);
  });
});
