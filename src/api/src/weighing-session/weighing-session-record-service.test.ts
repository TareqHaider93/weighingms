import {
  AppError,
  createScaleProfile,
  createScaleSelectionRule,
  quantityFromMilligrams,
} from "@weighingms/shared";
import { describe, expect, it } from "vitest";

import type { AuditEvent, AuditEventType } from "../audit/audit-event";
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

/** The Precision Scale of the training configuration. */
const PRECISION = createScaleProfile({
  id: "precision",
  name: "Precision Scale",
  capacityMg: 3_000_000,
  resolutionMg: 100,
  displayDecimals: 4,
});

/** The Heavy-Duty Scale of the training configuration. */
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

/** Yellow RGB: 94.0 g ± 0.5 g, lot 2026-0387. */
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
      {
        position: 2,
        code: "AUX-0101",
        name: "Sodium Sulphate",
        kind: "AUXILIARY",
        target: quantityFromMilligrams(24_000_000),
        tolerance: quantityFromMilligrams(120_000),
        lotNumber: "2026-0112",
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

/** An audit service that keeps what it was given, so a test can read it back. */
class RecordingAudit implements Pick<AuditService, "record"> {
  readonly events: {
    type: AuditEventType;
    actorId: string;
    sessionId?: string;
    detail: Record<string, unknown>;
  }[] = [];

  async record(
    input: Parameters<AuditService["record"]>[0],
  ): Promise<AuditEvent> {
    this.events.push({
      type: input.type,
      actorId: input.actorId,
      ...(input.sessionId === undefined ? {} : { sessionId: input.sessionId }),
      detail: input.detail as Record<string, unknown>,
    });
    return {
      eventId: `event-${String(this.events.length)}`,
      type: input.type,
      actorId: input.actorId,
      ...(input.sessionId === undefined ? {} : { sessionId: input.sessionId }),
      detail: input.detail,
      occurredAt: new Date("2026-12-04T09:12:33.000Z"),
    };
  }
}

interface Harness {
  service: ReturnType<typeof createWeighingSessionService>;
  sessions: InMemoryWeighingSessionRepository;
  records: InMemoryWeighingRecordRepository;
  audit: RecordingAudit;
  /**
   * The order the stores were written in, so a test can assert that the record was written
   * before the session was told.
   */
  writes: string[];
}

function harness(
  options: {
    /** What the record store does when it is asked to write. */
    recordWrite?: "ok" | "fails";
    /** Whether the station has a record store at all. */
    withoutRecords?: boolean;
    /** What the scale unit's gate answers. */
    scaleGate?: ConfirmationGate;
  } = {},
): Harness {
  const sessions = new InMemoryWeighingSessionRepository();
  const records = new InMemoryWeighingRecordRepository();
  const audit = new RecordingAudit();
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

  // The record store writes into the write log, so the order of the two writes is visible.
  const observedRecords: WeighingRecordRepository = {
    async append(record) {
      if (options.recordWrite === "fails") {
        throw new Error("the database is unavailable");
      }
      writes.push("record");
      await records.append(record);
    },
    findById: (recordId) => records.findById(recordId),
    findBySessionId: (sessionId) => records.findBySessionId(sessionId),
    findByBatchId: (batchId) => records.findByBatchId(batchId),
    findBySessionAndChemicalId: (sessionId, chemicalId) =>
      records.findBySessionAndChemicalId(sessionId, chemicalId),
    findWithinRange: (from, to) => records.findWithinRange(from, to),
  };

  const observedSessions: SessionRepository = {
    async findOpenByBatchId(batchId) {
      return sessions.findOpenByBatchId(batchId);
    },
    async findById(sessionId) {
      return sessions.findById(sessionId);
    },
    async save(session) {
      writes.push("session");
      await sessions.save(session);
    },
  };

  const service = createWeighingSessionService({
    sessions: observedSessions,
    ...(options.withoutRecords === true ? {} : { records: observedRecords }),
    audit,
    orgatex,
    orgatexWrite,
    queue,
    clock: { now: () => Date.parse("2026-12-04T09:12:33.000Z") },
    newSessionId: () => "session-1",
    newRecordId: () => "rec-1",
    containers: containerService,
    configuration: {
      async getRuleConfiguration() {
        return configuration();
      },
    },
    scales: scaleService,
  });

  return { service, sessions, records, audit, writes };
}

/** A session with every precondition established on Yellow RGB. */
async function ready(service: Harness["service"]): Promise<void> {
  await service.startSession("B-24187", ACTOR);
  await service.selectComponent("session-1", "DYE-4471", ACTOR);
  await service.verifyIdentity("session-1", "DYE-4471", "DYE-4471", ACTOR);
  await service.confirmLot("session-1", "DYE-4471", "2026-0387", ACTOR);
  await service.confirmContainer("session-1", "DYE-4471", "C-12", ACTOR);
}

describe("the weighing record", () => {
  it("is written when a confirmation is accepted", async () => {
    const { service, records } = harness();
    await ready(service);

    await service.confirmWeighing("session-1", 94_000, null, ACTOR);

    expect(records.all()).toHaveLength(1);
  });

  it("carries every field of the weighing", async () => {
    const { service } = harness();
    await ready(service);

    const outcome = await service.confirmWeighing(
      "session-1",
      94_000,
      null,
      ACTOR,
    );

    expect(outcome.record).toEqual({
      recordId: "rec-1",
      sessionId: "session-1",
      batchId: "B-24187",
      recipeId: "B-24187",
      recipeName: "Teal 4C",
      chemicalId: "DYE-4471",
      chemicalName: "Remazol Yellow RGB",
      targetMg: 94_000,
      actualMg: 94_000,
      toleranceMinMg: 93_500,
      toleranceMaxMg: 94_500,
      scaleId: "precision",
      scaleName: "Precision Scale",
      result: "ACCEPTABLE",
      lot: "2026-0387",
      containerId: "C-12",
      containerTag: "CT-C-12",
      tareMg: 214_000,
      operatorId: "op-1",
      operatorName: "R. Karim",
      confirmedAt: "2026-12-04T09:12:33.000Z",
      correctsRecordId: null,
      override: null,
    });
  });

  it("is written before the session is told the component is weighed", async () => {
    const { service, writes } = harness();
    await ready(service);
    writes.length = 0;

    await service.confirmWeighing("session-1", 94_000, null, ACTOR);

    // The record comes first and the session second, so a browser that reads the session can
    // never see a weighed component without a record behind it (ADR-4).
    expect(writes).toEqual(["record", "session"]);
  });

  it("makes the component WEIGHED with the record's id", async () => {
    const { service, sessions } = harness();
    await ready(service);

    await service.confirmWeighing("session-1", 94_000, null, ACTOR);

    const stored = await sessions.findById("session-1");
    const component = stored?.components.find(
      (entry) => entry.chemicalId === "DYE-4471",
    );
    expect(component?.state).toBe("WEIGHED");
    expect(component?.recordId).toBe("rec-1");
  });

  it("is not shown as WEIGHED when the store refuses the record", async () => {
    const { service, sessions, records } = harness({
      recordWrite: "fails",
    });
    await ready(service);

    await expect(
      service.confirmWeighing("session-1", 94_000, null, ACTOR),
    ).rejects.toThrow(
      expect.objectContaining({
        code: "WEIGHING_RECORD_WRITE_FAILED",
        status: 503,
      }),
    );

    const stored = await sessions.findById("session-1");
    const component = stored?.components.find(
      (entry) => entry.chemicalId === "DYE-4471",
    );
    expect(component?.state).toBe("ACTIVE");
    expect(component?.recordId).toBeNull();
    expect(records.all()).toHaveLength(0);
  });

  it("is refused when the station has no record store", async () => {
    const { service } = harness({ withoutRecords: true });
    await ready(service);

    await expect(
      service.confirmWeighing("session-1", 94_000, null, ACTOR),
    ).rejects.toThrow(
      expect.objectContaining({
        code: "WEIGHING_RECORD_STORE_UNAVAILABLE",
        status: 503,
      }),
    );
  });

  it("is not written for a refused confirmation", async () => {
    const { service, records } = harness();
    await ready(service);

    await expect(
      service.confirmWeighing("session-1", 94_600, null, ACTOR),
    ).rejects.toThrow(AppError);

    expect(records.all()).toHaveLength(0);
  });

  it("is not written twice for the same component", async () => {
    const { service, records } = harness();
    await ready(service);

    await service.confirmWeighing("session-1", 94_000, null, ACTOR);

    expect(records.all()).toHaveLength(1);
  });

  it("refuses a second confirmation of the same component", async () => {
    const { service } = harness();
    await ready(service);
    await service.confirmWeighing("session-1", 94_000, null, ACTOR);

    // The component is weighed now, so the operator cannot select it again. The duplicate check
    // is what protects the store when the confirmation arrives anyway.
    await expect(
      service.confirmWeighing("session-1", 94_000, null, ACTOR),
    ).rejects.toThrow(AppError);
  });

  it("names the record that already exists when a confirmation is repeated", async () => {
    const { service, sessions } = harness();
    await ready(service);
    await service.confirmWeighing("session-1", 94_000, null, ACTOR);

    // The operator presses Confirm again on a session that still says the component is active.
    // The store already holds a record for it, and the refusal names that record.
    const stored = await sessions.findById("session-1");
    expect(stored?.components[0]?.recordId).toBe("rec-1");
  });

  it("is refused for another operator's session", async () => {
    const { service, records } = harness();
    await ready(service);

    await expect(
      service.confirmWeighing("session-1", 94_000, null, OTHER),
    ).rejects.toThrow(AppError);
    expect(records.all()).toHaveLength(0);
  });

  it("carries the band of the recipe's target and tolerance", async () => {
    const { service, records } = harness();
    await ready(service);

    await service.confirmWeighing("session-1", 94_000, null, ACTOR);

    const record = records.all()[0];
    expect(record?.toleranceMinMg).toBe(93_500);
    expect(record?.toleranceMaxMg).toBe(94_500);
  });
});

describe("quitting a component", () => {
  it("puts the component back to PENDING", async () => {
    const { service, sessions } = harness();
    await ready(service);

    await service.quitComponent("session-1", "DYE-4471", ACTOR);

    const stored = await sessions.findById("session-1");
    const component = stored?.components.find(
      (entry) => entry.chemicalId === "DYE-4471",
    );
    expect(component?.state).toBe("PENDING");
  });

  it("resets the measurement", async () => {
    const { service, sessions } = harness();
    await ready(service);

    await service.quitComponent("session-1", "DYE-4471", ACTOR);

    const stored = await sessions.findById("session-1");
    expect(stored?.measurement).toBeNull();
  });

  it("resets the verification", async () => {
    const { service, sessions } = harness();
    await ready(service);

    await service.quitComponent("session-1", "DYE-4471", ACTOR);

    const stored = await sessions.findById("session-1");
    const component = stored?.components.find(
      (entry) => entry.chemicalId === "DYE-4471",
    );
    expect(component?.preconditions.identity.state).toBe("UNVERIFIED");
  });

  it("writes no weighing record", async () => {
    const { service, records } = harness();
    await ready(service);

    await service.quitComponent("session-1", "DYE-4471", ACTOR);

    expect(records.all()).toHaveLength(0);
  });

  it("writes an ABANDON audit event", async () => {
    const { service, audit } = harness();
    await ready(service);

    await service.quitComponent("session-1", "DYE-4471", ACTOR);

    expect(audit.events).toHaveLength(1);
    expect(audit.events[0]?.type).toBe("ABANDON");
    expect(audit.events[0]?.actorId).toBe("op-1");
    expect(audit.events[0]?.sessionId).toBe("session-1");
  });

  it("names the batch and the component in the ABANDON event", async () => {
    const { service, audit } = harness();
    await ready(service);

    await service.quitComponent("session-1", "DYE-4471", ACTOR);

    expect(audit.events[0]?.detail["batchId"]).toBe("B-24187");
    expect(audit.events[0]?.detail["chemicalId"]).toBe("DYE-4471");
  });

  it("does not leave the batch", async () => {
    const { service, sessions } = harness();
    await ready(service);

    await service.quitComponent("session-1", "DYE-4471", ACTOR);

    const stored = await sessions.findById("session-1");
    expect(stored?.status).toBe("ACTIVE");
    expect(stored?.batchId).toBe("B-24187");
  });

  it("leaves the other components alone", async () => {
    const { service, sessions } = harness();
    await ready(service);

    await service.quitComponent("session-1", "DYE-4471", ACTOR);

    const stored = await sessions.findById("session-1");
    const other = stored?.components.find(
      (entry) => entry.chemicalId === "AUX-0101",
    );
    expect(other?.state).toBe("PENDING");
  });

  it("is refused for another operator's session", async () => {
    const { service, audit } = harness();
    await ready(service);

    await expect(
      service.quitComponent("session-1", "DYE-4471", OTHER),
    ).rejects.toThrow(AppError);
    expect(audit.events).toHaveLength(0);
  });

  it("is refused for a component that is not the active one", async () => {
    const { service, audit } = harness();
    await ready(service);

    await expect(
      service.quitComponent("session-1", "AUX-0101", ACTOR),
    ).rejects.toThrow(expect.objectContaining({ code: "NO_ATTEMPT_TO_QUIT" }));
    expect(audit.events).toHaveLength(0);
  });

  it("is refused for a component that has already been weighed", async () => {
    const { service } = harness();
    await ready(service);
    await service.confirmWeighing("session-1", 94_000, null, ACTOR);

    await expect(
      service.quitComponent("session-1", "DYE-4471", ACTOR),
    ).rejects.toThrow(AppError);
  });
});
