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
import type { ScaleService } from "../scales/scale-service";

import { InMemoryWeighingSessionRepository } from "./testing/in-memory-weighing-session-repository";
import {
  approachingPercentFromBasisPoints,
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

/** Yellow RGB: 94.0 g ± 0.5 g, and Soda Ash: 1.500 kg ± 7.5 g. */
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
        name: "Soda Ash",
        kind: "AUXILIARY",
        target: quantityFromMilligrams(1_500_000),
        tolerance: quantityFromMilligrams(7_500),
        lotNumber: "2026-0155",
      },
    ],
  };
}

/** The configuration of the training station. */
function configuration(
  approachingPercentageBasisPoints = 1000,
): RuleConfiguration {
  return {
    scaleSelection: createScaleSelectionRule({
      thresholdMg: 3_000_000,
      atOrBelow: PRECISION,
      above: HEAVY_DUTY,
    }),
    approachingPercentageBasisPoints,
    scales: [],
  };
}

interface Harness {
  service: ReturnType<typeof createWeighingSessionService>;
  sessions: InMemoryWeighingSessionRepository;
}

function harness(
  options: {
    /** The configuration the station reads. */
    configuration?: RuleConfiguration | null;
    /** The recipe the outside system serves. */
    recipe?: OrgatexRecipe;
  } = {},
): Harness {
  const sessions = new InMemoryWeighingSessionRepository();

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
      };
    },
    async attemptConfirmation(scaleId: string) {
      return {
        scaleId,
        canConfirm: true,
        reasons: [],
        message: "",
        scaleName: "Precision Scale",
      };
    },
  };

  const dependencies = {
    sessions,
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
              return options.configuration ?? configuration();
            },
          },
        });

  return { service, sessions };
}

/** A session with Yellow RGB as the active component. */
async function started(
  service: Harness["service"],
  chemicalId = "DYE-4471",
): Promise<void> {
  await service.startSession("B-24187", ACTOR);
  await service.selectComponent("session-1", chemicalId, ACTOR);
}

describe("the surplus report", () => {
  it("reports the surplus of 96.4 g for a 94.0 g target", async () => {
    const { service } = harness();
    await started(service);

    const report = await service.getOvershoot("session-1", 96_400, ACTOR);

    expect(report.state.isOvershooting).toBe(true);
    expect(report.state.surplus?.amountMg).toBe(2_400);
    expect(report.state.surplus?.percentOfTarget).toBe(2.55);
  });

  it("is computed for the active component", async () => {
    const { service } = harness();
    await started(service);

    const report = await service.getOvershoot("session-1", 96_400, ACTOR);

    expect(report.targetMg).toBe(94_000);
    expect(report.toleranceMg).toBe(500);
    expect(report.minMg).toBe(93_500);
    expect(report.maxMg).toBe(94_500);
  });

  it("is computed against the scale the rule selects", async () => {
    const { service } = harness();
    await started(service);

    const report = await service.getOvershoot("session-1", 96_400, ACTOR);

    expect(report.scaleId).toBe("precision");
    expect(report.scaleName).toBe("Precision Scale");
  });

  it("changes no other component's target", async () => {
    const { service, sessions } = harness();
    await started(service);

    await service.getOvershoot("session-1", 96_400, ACTOR);

    const stored = await sessions.findById("session-1");
    const other = stored?.components.find(
      (component) => component.chemicalId === "AUX-0101",
    );
    expect(other?.targetMg).toBe(1_500_000);
    expect(other?.toleranceMg).toBe(7_500);
    expect(other?.state).toBe("PENDING");
  });

  it("writes nothing to the session", async () => {
    const { service, sessions } = harness();
    await started(service);
    const before = await sessions.findById("session-1");

    await service.getOvershoot("session-1", 96_400, ACTOR);

    const after = await sessions.findById("session-1");
    expect(after).toEqual(before);
  });

  it("has no surplus for a reading inside the band", async () => {
    const { service } = harness();
    await started(service);

    const report = await service.getOvershoot("session-1", 94_000, ACTOR);

    expect(report.state.isOvershooting).toBe(false);
    expect(report.state.surplus).toBeNull();
  });

  it("returns to ACCEPTABLE when the weight comes back into range", async () => {
    const { service } = harness();
    await started(service);

    const over = await service.getOvershoot("session-1", 96_400, ACTOR);
    expect(over.state.isOvershooting).toBe(true);

    const back = await service.getOvershoot("session-1", 94_100, ACTOR);
    expect(back.state.isOvershooting).toBe(false);
    expect(back.state.classification).toBe("ACCEPTABLE");
    expect(back.state.surplus).toBeNull();
  });

  it("states the session's own facts when there is no reading", async () => {
    const { service } = harness();
    await started(service);

    const report = await service.getOvershoot("session-1", null, ACTOR);

    expect(report.state.classification).toBeNull();
    expect(report.state.surplus).toBeNull();
    expect(report.targetMg).toBe(94_000);
    expect(report.maxMg).toBe(94_500);
  });

  it("says nothing about a session with no active component", async () => {
    const { service } = harness();
    await service.startSession("B-24187", ACTOR);

    const report = await service.getOvershoot("session-1", 96_400, ACTOR);

    expect(report.targetMg).toBeNull();
    expect(report.state.classification).toBeNull();
    expect(report.state.surplus).toBeNull();
  });

  it("is refused for another operator's session", async () => {
    const { service } = harness();
    await started(service);

    await expect(
      service.getOvershoot("session-1", 96_400, OTHER),
    ).rejects.toThrow(AppError);
  });

  it("is refused for an unknown session", async () => {
    const { service } = harness();

    await expect(service.getOvershoot("nope", 96_400, ACTOR)).rejects.toThrow(
      AppError,
    );
  });
});

describe("the configured approaching percentage", () => {
  it("is converted from basis points to the kernel's whole percent", () => {
    expect(approachingPercentFromBasisPoints(1000)).toBe(10);
  });

  it("is converted exactly when it is a whole number of percent", () => {
    expect(approachingPercentFromBasisPoints(2000)).toBe(20);
    expect(approachingPercentFromBasisPoints(100)).toBe(1);
  });

  it("is refused when it is not a whole number of percent", () => {
    // 1250 basis points is 12.5 %. The kernel cannot hold that, and rounding it would run a rule
    // the supervisor did not configure.
    expect(() => approachingPercentFromBasisPoints(1250)).toThrow(AppError);
    expect(() => approachingPercentFromBasisPoints(50)).toThrow(AppError);
  });

  it("names the value that cannot be run", () => {
    expect(() => approachingPercentFromBasisPoints(1250)).toThrow(
      expect.objectContaining({
        code: "INVALID_APPROACHING_PERCENT",
        details: expect.objectContaining({
          approachingPercentageBasisPoints: 1250,
        }),
      }),
    );
  });

  it("is used for the report's hints", async () => {
    const { service } = harness({ configuration: configuration(1000) });
    await started(service);

    // 90 % of 94 000 mg is 84 600 mg, and the configured hint appears at or above it.
    const report = await service.getOvershoot("session-1", 84_600, ACTOR);

    expect(report.state.hints?.isApproaching).toBe(true);
  });

  it("is refused when the configuration holds a percentage the kernel cannot run", async () => {
    const { service } = harness({ configuration: configuration(1250) });
    await started(service);

    await expect(
      service.getOvershoot("session-1", 96_400, ACTOR),
    ).rejects.toThrow(
      expect.objectContaining({ code: "INVALID_APPROACHING_PERCENT" }),
    );
  });

  it("does not stop the confirmation gate from refusing an overshoot", async () => {
    // The gate's own reason for an overshoot does not depend on the hint threshold.
    const { service } = harness({ configuration: configuration(1250) });
    await started(service);

    await expect(
      service.confirmWeighing("session-1", 96_400, null, ACTOR),
    ).rejects.toThrow(AppError);
  });
});
