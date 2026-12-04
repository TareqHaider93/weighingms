import {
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

/** An audit service that always fails, so a test can see that the resume fails with it. */
class FailingAudit implements Pick<AuditService, "record"> {
  async record(): Promise<AuditEvent> {
    throw new Error("the audit store is unavailable");
  }
}

interface Harness {
  service: ReturnType<typeof createWeighingSessionService>;
  sessions: InMemoryWeighingSessionRepository;
  records: InMemoryWeighingRecordRepository;
  audit: RecordingAudit;
  /** The order the stores were written in, so a test can assert the order of the writes. */
  writes: string[];
  /** The status requests the station made of the outside system. */
  statusRequests: { batchId: string; status: string }[];
}

function harness(
  options: {
    /** What the audit store does when it is asked to write. */
    auditWrite?: "ok" | "fails";
    /** Whether the station has an audit service at all. */
    withoutAudit?: boolean;
  } = {},
): Harness {
  const sessions = new InMemoryWeighingSessionRepository();
  const records = new InMemoryWeighingRecordRepository();
  const audit = new RecordingAudit();
  const writes: string[] = [];
  const statusRequests: { batchId: string; status: string }[] = [];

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
    async updateBatchStatus(batchId, status) {
      statusRequests.push({ batchId, status });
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
      return {
        scaleId,
        canConfirm: true,
        reasons: [],
        message: "",
        scaleName: "Precision Scale",
      } satisfies ConfirmationGate;
    },
    async attemptConfirmation(scaleId: string) {
      return {
        scaleId,
        canConfirm: true,
        reasons: [],
        message: "",
        scaleName: "Precision Scale",
      } satisfies ConfirmationGate;
    },
  };

  const observedRecords: WeighingRecordRepository = {
    async append(record) {
      writes.push("record");
      await records.append(record);
    },
    findById: (recordId) => records.findById(recordId),
    findByBatchId: (batchId) => records.findByBatchId(batchId),
    findBySessionId: (sessionId) => records.findBySessionId(sessionId),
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

  const auditService: Pick<AuditService, "record"> =
    options.auditWrite === "fails" ? new FailingAudit() : audit;

  const service = createWeighingSessionService({
    sessions: observedSessions,
    records: observedRecords,
    ...(options.withoutAudit === true ? {} : { audit: auditService }),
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

  return { service, sessions, records, audit, writes, statusRequests };
}

/**
 * A session interrupted mid-weighing: the first component is active, its preconditions are
 * established, and the browser has been closed.
 */
async function interrupted(
  service: Harness["service"],
  actor: SessionActor = ACTOR,
): Promise<void> {
  await service.startSession("B-24187", actor);
  await service.selectComponent("session-1", "DYE-4471", actor);
  await service.verifyIdentity("session-1", "DYE-4471", "DYE-4471", actor);
  await service.confirmLot("session-1", "DYE-4471", "2026-0387", actor);
  await service.confirmContainer("session-1", "DYE-4471", "C-12", actor);
}

describe("the resume", () => {
  it("is accepted for an interrupted session", async () => {
    const { service } = harness();
    await interrupted(service);

    const outcome = await service.resumeSession("session-1", ACTOR);

    expect(outcome.resumed).toBe(true);
  });

  it("puts the operator back on the component in progress", async () => {
    const { service } = harness();
    await interrupted(service);

    const outcome = await service.resumeSession("session-1", ACTOR);

    expect(outcome.session.active?.chemicalId).toBe("DYE-4471");
    expect(outcome.session.active?.state).toBe("ACTIVE");
  });

  it("clears the measurement of the interrupted attempt", async () => {
    const { service, sessions } = harness();
    await interrupted(service);

    await service.resumeSession("session-1", ACTOR);

    const stored = await sessions.findById("session-1");
    expect(stored?.measurement).toBeNull();
  });

  it("clears the preconditions of the interrupted attempt", async () => {
    const { service, sessions } = harness();
    await interrupted(service);

    await service.resumeSession("session-1", ACTOR);

    const stored = await sessions.findById("session-1");
    const active = stored?.components.find(
      (component) => component.chemicalId === "DYE-4471",
    );
    expect(active?.preconditions.identity.state).toBe("UNVERIFIED");
    expect(active?.preconditions.lot.state).toBe("UNCONFIRMED");
    expect(active?.preconditions.container.state).toBe("UNCONFIRMED");
  });

  it("writes no weighing record", async () => {
    const { service, records } = harness();
    await interrupted(service);

    await service.resumeSession("session-1", ACTOR);

    expect(records.all()).toHaveLength(0);
  });

  it("leaves a confirmed component weighed, with its record", async () => {
    const { service, records } = harness();
    await interrupted(service);
    await service.confirmWeighing("session-1", 94_000, null, ACTOR);
    await service.selectComponent("session-1", "AUX-0101", ACTOR);

    await service.resumeSession("session-1", ACTOR);

    expect(records.all()).toHaveLength(1);
    const stored = await service.getSession("session-1", ACTOR);
    const confirmed = stored.session.components.find(
      (component) => component.chemicalId === "DYE-4471",
    );
    expect(confirmed?.state).toBe("WEIGHED");
    expect(confirmed?.recordId).toBe("rec-1");
  });

  it("creates no second record when the resume is followed by a weighing", async () => {
    const { service, records } = harness();
    await interrupted(service);
    // The operator confirms the first component, moves to the second and is interrupted there.
    await service.confirmWeighing("session-1", 94_000, null, ACTOR);
    await service.selectComponent("session-1", "AUX-0101", ACTOR);

    await service.resumeSession("session-1", ACTOR);

    // The confirmed component is not the one in progress, so the resume restarts the second one
    // and the first one's record is left exactly as it was.
    expect(records.all()).toHaveLength(1);
    const stored = await service.getSession("session-1", ACTOR);
    const confirmed = stored.session.components.find(
      (component) => component.chemicalId === "DYE-4471",
    );
    expect(confirmed?.recordId).toBe("rec-1");
    expect(confirmed?.state).toBe("WEIGHED");
  });

  it("refuses a second weighing of a component the resume left confirmed", async () => {
    const { service, records } = harness();
    await interrupted(service);
    await service.confirmWeighing("session-1", 94_000, null, ACTOR);
    await service.selectComponent("session-1", "AUX-0101", ACTOR);

    await service.resumeSession("session-1", ACTOR);

    // The resume put the operator back on the second component, whose preconditions were reset, so
    // the confirmation is refused by the gate. The record store still holds exactly one record.
    await expect(
      service.confirmWeighing("session-1", 94_000, null, ACTOR),
    ).rejects.toMatchObject({ code: "CONFIRMATION_REFUSED" });
    expect(records.all()).toHaveLength(1);
  });

  it("refuses a resume of a session whose last weighing was already confirmed", async () => {
    const { service, records } = harness();
    await interrupted(service);
    await service.confirmWeighing("session-1", 94_000, null, ACTOR);

    // The browser closed after the confirmation, so there is no interrupted attempt to restart.
    await expect(
      service.resumeSession("session-1", ACTOR),
    ).rejects.toMatchObject({ code: "NO_ATTEMPT_TO_RESUME" });
    expect(records.all()).toHaveLength(1);
  });

  it("writes a RESUME audit event", async () => {
    const { service, audit } = harness();
    await interrupted(service);

    await service.resumeSession("session-1", ACTOR);

    expect(audit.events).toHaveLength(1);
    expect(audit.events[0]?.type).toBe("RESUME");
  });

  it("names the resuming operator as the actor", async () => {
    const { service, audit } = harness();
    await interrupted(service);

    await service.resumeSession("session-1", ACTOR);

    expect(audit.events[0]?.actorId).toBe("op-1");
  });

  it("carries the session and the batch in the event", async () => {
    const { service, audit } = harness();
    await interrupted(service);

    await service.resumeSession("session-1", ACTOR);

    expect(audit.events[0]?.sessionId).toBe("session-1");
    expect(audit.events[0]?.detail["batchId"]).toBe("B-24187");
  });

  it("carries the component in progress in the event", async () => {
    const { service, audit } = harness();
    await interrupted(service);

    await service.resumeSession("session-1", ACTOR);

    expect(audit.events[0]?.detail["chemicalId"]).toBe("DYE-4471");
  });

  it("writes the event before the session is saved", async () => {
    const { service, writes } = harness();
    await interrupted(service);
    writes.length = 0;

    await service.resumeSession("session-1", ACTOR);

    expect(writes).toEqual(["session"]);
  });

  it("does not touch the outside system", async () => {
    const { service, statusRequests } = harness();
    await interrupted(service);
    statusRequests.length = 0;

    await service.resumeSession("session-1", ACTOR);

    expect(statusRequests).toEqual([]);
  });

  it("is refused for a session that does not exist", async () => {
    const { service } = harness();

    await expect(
      service.resumeSession("session-999", ACTOR),
    ).rejects.toMatchObject({ code: "SESSION_NOT_FOUND" });
  });

  it("is refused for a session with nothing in progress", async () => {
    const { service } = harness();
    await service.startSession("B-24187", ACTOR);

    await expect(
      service.resumeSession("session-1", ACTOR),
    ).rejects.toMatchObject({ code: "NO_ATTEMPT_TO_RESUME" });
  });

  it("is refused when the station has no audit service", async () => {
    const { service, sessions } = harness({ withoutAudit: true });
    await interrupted(service);

    await expect(
      service.resumeSession("session-1", ACTOR),
    ).rejects.toMatchObject({ code: "AUDIT_UNAVAILABLE" });

    const stored = await sessions.findById("session-1");
    expect(stored?.activeChemicalId).toBe("DYE-4471");
  });

  it("is refused when the audit event cannot be written", async () => {
    const { service, sessions } = harness({ auditWrite: "fails" });
    await interrupted(service);

    await expect(service.resumeSession("session-1", ACTOR)).rejects.toThrow();

    const stored = await sessions.findById("session-1");
    expect(stored?.activeChemicalId).toBe("DYE-4471");
  });
});

describe("the handover", () => {
  it("is allowed for a different operator", async () => {
    const { service } = harness();
    await interrupted(service);

    const outcome = await service.resumeSession("session-1", OTHER);

    expect(outcome.handedOver).toBe(true);
  });

  it("gives the session to the new operator", async () => {
    const { service, sessions } = harness();
    await interrupted(service);

    await service.resumeSession("session-1", OTHER);

    const stored = await sessions.findById("session-1");
    expect(stored?.operatorId).toBe("op-2");
    expect(stored?.operatorName).toBe("S. Rahman");
  });

  it("names the previous operator in the answer", async () => {
    const { service } = harness();
    await interrupted(service);

    const outcome = await service.resumeSession("session-1", OTHER);

    expect(outcome.previousOperatorId).toBe("op-1");
    expect(outcome.previousOperatorName).toBe("R. Karim");
  });

  it("names the previous operator in the audit event", async () => {
    const { service, audit } = harness();
    await interrupted(service);

    await service.resumeSession("session-1", OTHER);

    expect(audit.events[0]?.detail["previousOperatorId"]).toBe("op-1");
    expect(audit.events[0]?.detail["previousOperatorName"]).toBe("R. Karim");
  });

  it("names the new operator as the actor", async () => {
    const { service, audit } = harness();
    await interrupted(service);

    await service.resumeSession("session-1", OTHER);

    expect(audit.events[0]?.actorId).toBe("op-2");
  });

  it("is not a handover when the operator is the one holding the session", async () => {
    const { service } = harness();
    await interrupted(service);

    const outcome = await service.resumeSession("session-1", ACTOR);

    expect(outcome.handedOver).toBe(false);
    expect(outcome.previousOperatorId).toBeNull();
    expect(outcome.previousOperatorName).toBeNull();
  });

  it("names no previous operator in the event when nobody changed", async () => {
    const { service, audit } = harness();
    await interrupted(service);

    await service.resumeSession("session-1", ACTOR);

    expect(audit.events[0]?.detail["previousOperatorId"]).toBeUndefined();
  });

  it("leaves the session with the operator who resumes it", async () => {
    const { service, sessions } = harness();
    await interrupted(service);

    await service.resumeSession("session-1", OTHER);

    const stored = await sessions.findById("session-1");
    expect(stored?.operatorId).toBe("op-2");
  });

  it("lets the new operator carry on with the batch", async () => {
    const { service } = harness();
    await interrupted(service);

    await service.resumeSession("session-1", OTHER);

    const view = await service.getSession("session-1", OTHER);
    expect(view.session.batchId).toBe("B-24187");
    expect(view.active?.chemicalId).toBe("DYE-4471");
  });
});
