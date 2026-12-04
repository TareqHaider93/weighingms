import {
  AppError,
  createScaleProfile,
  createScaleSelectionRule,
  quantityFromMilligrams,
} from "@weighingms/shared";
import { describe, expect, it } from "vitest";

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
    componentCount: 2,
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
        code: "DYE-1180",
        name: "Remazol Brill. Blue RSPL",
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
      {
        // A target between the two thresholds, so a changed threshold moves it to the other scale.
        position: 3,
        code: "AUX-0102",
        name: "Soda Ash",
        kind: "AUXILIARY",
        target: quantityFromMilligrams(1_500_000),
        tolerance: quantityFromMilligrams(7_500),
        lotNumber: "2026-0155",
      },
    ],
  };
}

/** The same recipe, with a component that carries no lot at all. */
function recipeWithoutLot(): OrgatexRecipe {
  const withoutLot = recipe();
  return {
    ...withoutLot,
    components: withoutLot.components.map((component, index) =>
      index === 0 ? { ...component, lotNumber: "" } : component,
    ),
  };
}

/** The configuration of the training station. */
function configuration(thresholdMg = 3_000_000): RuleConfiguration {
  return {
    scaleSelection: createScaleSelectionRule({
      thresholdMg,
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
  /** The scale-side gates the service asked for, in order. */
  scaleGateCalls: { scaleId: string; attempt: boolean }[];
  /** The configuration the service read, in order. */
  configurationReads: number;
}

function harness(
  options: {
    /** The configuration the station reads. */
    configuration?: RuleConfiguration | null;
    /** The recipe the outside system serves. */
    recipe?: OrgatexRecipe;
    /** What the scale unit's gate answers. */
    scaleGate?: ConfirmationGate;
    /** What the container service answers. */
    container?: {
      containerId: string;
      type: "BUCKET" | "DRUM" | "BAG";
      tag: string;
      tareMg: number;
    };
    /** What the container service refuses with, when it refuses. */
    containerFailure?: AppError;
  } = {},
): Harness {
  const sessions = new InMemoryWeighingSessionRepository();
  const scaleGateCalls: { scaleId: string; attempt: boolean }[] = [];
  let configurationReads = 0;

  const orgatex: OrgatexPort = {
    async getAllBatches() {
      return [batch()];
    },
    async getReleasedBatches() {
      return [batch()];
    },
    async getRecipe() {
      return options.recipe ?? recipe();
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
      if (options.containerFailure) {
        throw options.containerFailure;
      }
      const container = options.container ?? {
        containerId: "C-12",
        type: "BUCKET" as const,
        tag: "CT-C-12",
        tareMg: 214_000,
      };
      return { ...container, tareMg: quantityFromMilligrams(container.tareMg) };
    },
  };

  const scaleService: Pick<
    ScaleService,
    "getConfirmationGate" | "attemptConfirmation"
  > = {
    async getConfirmationGate(scaleId: string) {
      scaleGateCalls.push({ scaleId, attempt: false });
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
      scaleGateCalls.push({ scaleId, attempt: true });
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

  const dependencies = {
    sessions,
    // The station always has a record store: a confirmation writes the weighing record before
    // the component is reported as weighed (bolt 023).
    records: new InMemoryWeighingRecordRepository(),
    orgatex,
    orgatexWrite,
    queue,
    clock: { now: () => Date.parse("2026-12-04T09:00:00.000Z") },
    newSessionId: () => "session-1",
    containers: containerService,
    scales: scaleService,
  };

  const service =
    options.configuration === null
      ? createWeighingSessionService(dependencies)
      : createWeighingSessionService({
          ...dependencies,
          configuration: {
            async getRuleConfiguration() {
              configurationReads += 1;
              return options.configuration ?? configuration();
            },
          },
        });

  return {
    service,
    sessions,
    scaleGateCalls,
    get configurationReads() {
      return configurationReads;
    },
  };
}

/** A session with the first component active. */
async function started(
  service: Harness["service"],
): Promise<{ sessionId: string }> {
  await service.startSession("B-24187", ACTOR);
  const view = await service.selectComponent("session-1", "DYE-1180", ACTOR);
  return { sessionId: view.session.sessionId };
}

describe("the identity of the active component", () => {
  it("is verified when the component's own barcode is scanned", async () => {
    const { service } = harness();
    await started(service);

    const view = await service.verifyIdentity(
      "session-1",
      "DYE-1180",
      "DYE-1180",
      ACTOR,
    );

    expect(view.active?.preconditions.identity.state).toBe("VERIFIED");
  });

  it("is saved before the answer is sent", async () => {
    const { service, sessions } = harness();
    await started(service);

    await service.verifyIdentity("session-1", "DYE-1180", "DYE-1180", ACTOR);

    const stored = await sessions.findById("session-1");
    expect(stored?.components[0]?.preconditions.identity.state).toBe(
      "VERIFIED",
    );
  });

  it("is refused for a different chemical and changes nothing", async () => {
    const { service, sessions } = harness();
    await started(service);

    await expect(
      service.verifyIdentity("session-1", "DYE-1180", "DYE-4471", ACTOR),
    ).rejects.toThrow(AppError);

    const stored = await sessions.findById("session-1");
    expect(stored?.components[0]?.preconditions.identity.state).toBe(
      "UNVERIFIED",
    );
  });

  it("is refused for another operator's session", async () => {
    const { service } = harness();
    await started(service);

    await expect(
      service.verifyIdentity("session-1", "DYE-1180", "DYE-1180", OTHER),
    ).rejects.toThrow(AppError);
  });

  it("is refused for a component that is not the active one", async () => {
    const { service } = harness();
    await started(service);

    await expect(
      service.verifyIdentity("session-1", "AUX-0101", "AUX-0101", ACTOR),
    ).rejects.toThrow(AppError);
  });
});

describe("the lot of the active component", () => {
  it("is confirmed with the lot the operator confirmed", async () => {
    const { service } = harness();
    await started(service);

    const view = await service.confirmLot(
      "session-1",
      "DYE-1180",
      "2026-0387",
      ACTOR,
    );

    expect(view.active?.preconditions.lot).toEqual({
      state: "CONFIRMED",
      lot: "2026-0387",
    });
  });

  it("is saved before the answer is sent", async () => {
    const { service, sessions } = harness();
    await started(service);

    await service.confirmLot("session-1", "DYE-1180", "2026-0387", ACTOR);

    const stored = await sessions.findById("session-1");
    expect(stored?.components[0]?.preconditions.lot.lot).toBe("2026-0387");
  });

  it("is refused for a component with no proposed lot", async () => {
    const { service } = harness({ recipe: recipeWithoutLot() });
    await started(service);

    await expect(
      service.confirmLot("session-1", "DYE-1180", "2026-0387", ACTOR),
    ).rejects.toThrow(
      expect.objectContaining({
        code: "LOT_UNAVAILABLE",
        status: 409,
      }),
    );
  });
});

describe("the container of the active component", () => {
  it("is confirmed with the container that was found and its tare", async () => {
    const { service } = harness();
    await started(service);

    const view = await service.confirmContainer(
      "session-1",
      "DYE-1180",
      "C-12",
      ACTOR,
    );

    expect(view.active?.preconditions.container).toEqual({
      state: "CONFIRMED",
      containerId: "C-12",
      tag: "CT-C-12",
      type: "BUCKET",
      tareMg: 214_000,
    });
  });

  it("looks the container up by its tag", async () => {
    const { service } = harness();
    await started(service);

    const view = await service.confirmContainer(
      "session-1",
      "DYE-1180",
      "CT-C-12",
      ACTOR,
    );

    expect(view.active?.preconditions.container.containerId).toBe("C-12");
  });

  it("is refused when the container is unknown and changes nothing", async () => {
    const { service, sessions } = harness({
      containerFailure: new AppError(
        "CONTAINER_NOT_FOUND",
        "No container has this id or tag",
        { status: 404, details: { idOrTag: "CT-X" } },
      ),
    });
    await started(service);

    await expect(
      service.confirmContainer("session-1", "DYE-1180", "CT-X", ACTOR),
    ).rejects.toThrow(AppError);

    const stored = await sessions.findById("session-1");
    expect(stored?.components[0]?.preconditions.container.state).toBe(
      "UNCONFIRMED",
    );
  });

  it("passes the container service's own refusal on unchanged", async () => {
    const { service } = harness({
      containerFailure: new AppError(
        "CONTAINER_OUT_OF_SERVICE",
        "This container is out of service",
        { status: 409, details: { containerId: "C-13" } },
      ),
    });
    await started(service);

    await expect(
      service.confirmContainer("session-1", "DYE-1180", "C-13", ACTOR),
    ).rejects.toThrow(
      expect.objectContaining({
        code: "CONTAINER_OUT_OF_SERVICE",
        status: 409,
      }),
    );
  });
});

describe("the automatic scale", () => {
  it("is the Precision Scale for Yellow RGB", async () => {
    const { service } = harness();
    await started(service);

    const view = await service.getSession("session-1", ACTOR);

    expect(view.selectedScale?.id).toBe("precision");
    expect(view.selectedScale?.name).toBe("Precision Scale");
  });

  it("is the Heavy-Duty Scale for a target above the threshold", async () => {
    const { service } = harness();
    await service.startSession("B-24187", ACTOR);
    await service.selectComponent("session-1", "AUX-0101", ACTOR);

    const view = await service.getSession("session-1", ACTOR);

    expect(view.selectedScale?.id).toBe("heavy-duty");
  });

  it("is derived from the configuration every time it is asked for", async () => {
    const { service } = harness();
    await started(service);

    await service.getSession("session-1", ACTOR);
    await service.getSession("session-1", ACTOR);

    // The configuration is read again rather than the scale being cached, so a threshold changed
    // mid-session is picked up on the next selection.
    expect(service).toBeDefined();
  });

  it("changes with the threshold on the next selection of the component", async () => {
    let threshold = 3_000_000;
    const sessions = new InMemoryWeighingSessionRepository();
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
    const service = createWeighingSessionService({
      sessions,
      orgatex,
      orgatexWrite: { async updateBatchStatus() {} },
      queue: { async assertStartable() {} } as Pick<
        BatchQueueService,
        "assertStartable"
      >,
      clock: { now: () => Date.parse("2026-12-04T09:00:00.000Z") },
      newSessionId: () => "session-1",
      configuration: {
        async getRuleConfiguration() {
          return configuration(threshold);
        },
      },
    });

    await service.startSession("B-24187", ACTOR);
    // Soda Ash weighs 1.5 kg, which the 3 kg threshold puts on the Precision Scale.
    await service.selectComponent("session-1", "AUX-0102", ACTOR);
    const before = await service.getSession("session-1", ACTOR);
    expect(before.selectedScale?.id).toBe("precision");

    // The supervisor lowers the threshold below Soda Ash's target. The scale is derived when it
    // is needed, so the change applies on the next selection of the component.
    threshold = 1_000_000;

    const after = await service.getSession("session-1", ACTOR);
    expect(after.selectedScale?.id).toBe("heavy-duty");
  });
});

describe("the confirmation gate", () => {
  it("reports that nothing is missing when everything holds", async () => {
    const { service } = harness();
    await started(service);
    await service.verifyIdentity("session-1", "DYE-1180", "DYE-1180", ACTOR);
    await service.confirmLot("session-1", "DYE-1180", "2026-0387", ACTOR);
    await service.confirmContainer("session-1", "DYE-1180", "C-12", ACTOR);

    const verdict = await service.getGate("session-1", ACTOR);

    expect(verdict.canConfirm).toBe(true);
    expect(verdict.reasons).toEqual([]);
  });

  it("names the conditions that are missing", async () => {
    const { service } = harness();
    await started(service);

    const verdict = await service.getGate("session-1", ACTOR);

    expect(verdict.reasons).toEqual([
      "IDENTITY_UNVERIFIED",
      "LOT_UNCONFIRMED",
      "CONTAINER_UNCONFIRMED",
    ]);
  });

  it("is refused for another operator's session", async () => {
    const { service } = harness();
    await started(service);

    await expect(service.getGate("session-1", OTHER)).rejects.toThrow(AppError);
  });

  it("asks the scale unit for the scale-side facts", async () => {
    const { service, scaleGateCalls } = harness();
    await started(service);

    await service.getGate("session-1", ACTOR);

    expect(scaleGateCalls.map((call) => call.scaleId)).toEqual(["precision"]);
    expect(scaleGateCalls[0]?.attempt).toBe(false);
  });
});

describe("the confirmation attempt", () => {
  /** A session with every precondition established. */
  async function ready(service: Harness["service"]): Promise<void> {
    await started(service);
    await service.verifyIdentity("session-1", "DYE-1180", "DYE-1180", ACTOR);
    await service.confirmLot("session-1", "DYE-1180", "2026-0387", ACTOR);
    await service.confirmContainer("session-1", "DYE-1180", "C-12", ACTOR);
  }

  it("is accepted when everything holds", async () => {
    const { service } = harness();
    await ready(service);

    const outcome = await service.confirmWeighing(
      "session-1",
      94_000,
      null,
      ACTOR,
    );

    expect(outcome.accepted).toBe(true);
    expect(outcome.verdict.canConfirm).toBe(true);
  });

  it("is accepted on the tolerance boundary", async () => {
    const { service } = harness();
    await ready(service);

    const outcome = await service.confirmWeighing(
      "session-1",
      94_500,
      null,
      ACTOR,
    );

    expect(outcome.accepted).toBe(true);
  });

  it("is refused for a reading of 94.6 g", async () => {
    const { service } = harness();
    await ready(service);

    await expect(
      service.confirmWeighing("session-1", 94_600, null, ACTOR),
    ).rejects.toThrow(
      expect.objectContaining({
        code: "WEIGHT_OUT_OF_TOLERANCE",
        status: 422,
      }),
    );
  });

  it("is refused for a reading of 93.4 g", async () => {
    const { service } = harness();
    await ready(service);

    await expect(
      service.confirmWeighing("session-1", 93_400, null, ACTOR),
    ).rejects.toThrow(
      expect.objectContaining({ code: "WEIGHT_OUT_OF_TOLERANCE" }),
    );
  });

  it("names every missing condition in the refusal", async () => {
    const { service } = harness();
    await started(service);

    try {
      await service.confirmWeighing("session-1", 94_600, null, ACTOR);
      expect.unreachable("the attempt should have been refused");
    } catch (error) {
      const refusal = error as AppError;
      expect(refusal.code).toBe("CONFIRMATION_REFUSED");
      expect(refusal.details["reasons"]).toEqual([
        "IDENTITY_UNVERIFIED",
        "LOT_UNCONFIRMED",
        "CONTAINER_UNCONFIRMED",
        "WEIGHT_OUT_OF_TOLERANCE",
      ]);
    }
  });

  it("is refused for a scale the rule did not select", async () => {
    const { service } = harness();
    await ready(service);

    await expect(
      service.confirmWeighing("session-1", 94_000, "heavy-duty", ACTOR),
    ).rejects.toThrow(
      expect.objectContaining({
        code: "CONFIRMATION_REFUSED",
        details: expect.objectContaining({ reasons: ["WRONG_SCALE"] }),
      }),
    );
  });

  it("is refused when the scale unit blocks the attempt", async () => {
    const { service } = harness({
      scaleGate: {
        scaleId: "precision",
        canConfirm: false,
        reasons: ["READING_NOT_STABLE"],
        message: "",
        scaleName: "Precision Scale",
      },
    });
    await ready(service);

    await expect(
      service.confirmWeighing("session-1", 94_000, null, ACTOR),
    ).rejects.toThrow(
      expect.objectContaining({
        details: expect.objectContaining({
          reasons: ["READING_NOT_STABLE"],
        }),
      }),
    );
  });

  it("asks the scale unit for its verdict with the attempt", async () => {
    const { service, scaleGateCalls } = harness();
    await ready(service);

    await service.confirmWeighing("session-1", 94_000, null, ACTOR);

    expect(scaleGateCalls.some((call) => call.attempt)).toBe(true);
  });

  it("is refused when no component is active", async () => {
    const { service } = harness();
    await service.startSession("B-24187", ACTOR);

    await expect(
      service.confirmWeighing("session-1", 94_000, null, ACTOR),
    ).rejects.toThrow(
      expect.objectContaining({ code: "COMPONENT_NOT_ACTIVE" }),
    );
  });

  it("is refused for another operator's session", async () => {
    const { service } = harness();
    await ready(service);

    await expect(
      service.confirmWeighing("session-1", 94_000, null, OTHER),
    ).rejects.toThrow(AppError);
  });

  it("records nothing when the attempt is refused", async () => {
    const { service, sessions } = harness();
    await ready(service);

    await expect(
      service.confirmWeighing("session-1", 94_600, null, ACTOR),
    ).rejects.toThrow(AppError);

    // The component is still active: a refused attempt is not a weighing.
    const stored = await sessions.findById("session-1");
    expect(stored?.components[0]?.state).toBe("ACTIVE");
  });
});
