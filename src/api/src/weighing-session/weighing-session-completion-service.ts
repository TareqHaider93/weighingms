import { AppError, quantityFromMilligrams } from "@weighingms/shared";
import type { Logger } from "pino";

import type { OrgatexPort } from "../orgatex/orgatex-port";
import type { OrgatexWritePort } from "../orgatex/orgatex-write-port";
import type { OrgatexComponentKind } from "../orgatex/orgatex-types";
import type { PrintJobService } from "../tickets/print-job-service";
import type { TicketSummary } from "../tickets/ticket-types";
import type { WritebackService } from "../writeback/writeback-service";
import type { WritebackResult } from "../writeback/writeback-types";

import {
  buildSummary,
  type CompletionSummary,
  type SummaryFacts,
  type SummaryPrint,
  type SummaryWriteback,
} from "./completion-summary";
import type { SessionRepository } from "./session-repository";
import {
  completeSession,
  sessionNotFound,
  weighingRecordMissing,
  type WeighingSession,
} from "./weighing-session";
import type { WeighingRecordRepository } from "./weighing-record-repository";

/**
 * The completion of a weighing session, and the summary that is read from it.
 *
 * Two use cases sit here, and they are two sides of the same moment:
 *
 * - **Completing a session** finishes the station's own work: the session becomes `COMPLETED`, the
 *   consumption is posted to the outside system, the batch's status is advanced to `WEIGHED` and the
 *   ticket is printed.
 * - **Reading the summary** shows what was weighed. It is a read model over the stored records, so
 *   a finished batch can be opened again long after the session was closed.
 *
 * The rule that shapes everything here: **the weighing work is never lost because a downstream
 * system is down.** A failure of the write-back leaves the write-back `PENDING`; a failure of the
 * printer leaves the print `FAILED`. Neither undoes the completion, and neither is raised to the
 * operator as an error. The operator's weighing happened, and the station says so.
 */

/** The clock the moments are read from. */
export interface CompletionClock {
  /** The current instant, in milliseconds since the epoch. */
  now(): number;
}

/** The answer to a completion attempt. */
export interface CompletionOutcome {
  /** The completed session. */
  readonly session: WeighingSession;
  /** The summary of the completed batch. */
  readonly summary: CompletionSummary;
  /** The write-back's own state. */
  readonly writeback: SummaryWriteback;
  /** The print's own state. */
  readonly print: SummaryPrint;
}

export interface WeighingSessionCompletionService {
  /**
   * Completes the session (FR-30).
   *
   * Every component of the recipe must be finished, and every finished component must have a
   * weighing record. The session is saved **before** the outside systems are asked anything, so a
   * downstream failure can never undo the weighing.
   *
   * The completion is idempotent: a session that is already completed is completed again without
   * being completed twice, and the summary's elapsed time does not change.
   */
  completeSession(sessionId: string): Promise<CompletionOutcome>;
  /**
   * The summary of a completed session (FR-31).
   *
   * It is read from the stored records, so it is the same after a restart of the application.
   */
  getSummary(sessionId: string): Promise<CompletionSummary>;
  /**
   * The summary of a completed batch, found through its records (FR-32).
   *
   * A `WEIGHED` batch opened from the queue opens this, read-only.
   */
  getBatchSummary(batchId: string): Promise<CompletionSummary>;
}

export interface CompletionServiceDependencies {
  /** The sessions are stored here. */
  readonly sessions: SessionRepository;
  /** The weighing records are stored here, and the summary is read from them. */
  readonly records: WeighingRecordRepository;
  /** The write-back to the outside system (bolt 012). */
  readonly writeback: Pick<
    WritebackService,
    "postConsumption" | "getWritebackState"
  >;
  /** The printing side of the station (bolt 016). */
  readonly tickets: Pick<PrintJobService, "print" | "listJobs">;
  /** The outside system's write side: the batch's status. */
  readonly orgatexWrite: Pick<OrgatexWritePort, "updateBatchStatus">;
  /** The outside system's read side: the batch's order number, machine and shade. */
  readonly orgatex: Pick<OrgatexPort, "getAllBatches">;
  /** The clock the moments are read from. */
  readonly clock: CompletionClock;
  /** The logger the failures are written to. */
  readonly logger: Logger;
}

/** A batch the outside system does not know, or that was never weighed here. */
function batchSummaryNotFound(batchId: string): AppError {
  return new AppError(
    "BATCH_SUMMARY_NOT_FOUND",
    "No completed batch has this id",
    { status: 404, details: { batchId } },
  );
}

/**
 * The reason a failure is written down with, in a form that can be read without the other system's
 * access.
 */
function describeFailure(error: unknown): string {
  if (error instanceof AppError) {
    const reason = error.details["reason"];
    const detail = typeof reason === "string" ? `: ${reason}` : "";
    return `${error.code}${detail}`;
  }
  if (error instanceof Error) {
    return `${error.name}: ${error.message}`;
  }
  return "unknown failure";
}

export function createCompletionService({
  sessions,
  records,
  writeback,
  tickets,
  orgatexWrite,
  orgatex,
  clock,
  logger,
}: CompletionServiceDependencies): WeighingSessionCompletionService {
  /**
   * Reads the session and refuses one that is not there.
   *
   * A session of another operator is not found either: the operator has no business reading
   * another operator's session, and its existence is not theirs to learn.
   */
  async function read(sessionId: string): Promise<WeighingSession> {
    const session = await sessions.findById(sessionId);
    if (session === null) {
      throw sessionNotFound(sessionId);
    }
    return session;
  }

  /**
   * Checks that every finished component has a weighing record.
   *
   * ADR-4 promised that a component the station calls weighed always has a record behind it, and
   * this bolt extends that to an overridden component. A batch is never completed on the strength
   * of a weighing that was never recorded, so the completion is refused and the component is named.
   */
  async function assertRecordsExist(session: WeighingSession): Promise<void> {
    for (const component of session.components) {
      if (component.state !== "WEIGHED" && component.state !== "OVERRIDDEN") {
        continue;
      }
      const record =
        component.recordId === null
          ? null
          : await records.findById(component.recordId);
      if (record === null) {
        throw weighingRecordMissing(session.sessionId, component.chemicalId);
      }
    }
  }

  /**
   * The summary's facts about the outside systems.
   *
   * The write-back's state is read from the write-back service, which knows whether the outside
   * system took the consumption. The print's state is read from the print jobs of the batch.
   */
  async function factsFor(batchId: string): Promise<SummaryFacts> {
    const state = await readWritebackState(batchId);
    const print = await readPrintState(batchId);
    return { writeback: state, print };
  }

  /**
   * The write-back's state, or null when the batch has none.
   *
   * A write-back that cannot be read is reported as pending rather than as an error: the summary
   * must be readable even when the outside system is down.
   */
  async function readWritebackState(
    batchId: string,
  ): Promise<SummaryWriteback | null> {
    try {
      const state: WritebackResult | null =
        await writeback.getWritebackState(batchId);
      if (state === null) {
        return null;
      }
      return {
        state: state.state,
        confirmedAt: state.confirmedAt?.toISOString() ?? null,
        failureReason: state.failureReason ?? null,
      };
    } catch (error) {
      logger.error(
        { err: error, batchId, reason: describeFailure(error) },
        "the write-back state could not be read",
      );
      return {
        state: "PENDING",
        confirmedAt: null,
        failureReason: describeFailure(error),
      };
    }
  }

  /**
   * The print's state, or null when the batch has no print job.
   *
   * The print jobs are read through the print job service, which keeps them with the batch.
   */
  async function readPrintState(batchId: string): Promise<SummaryPrint | null> {
    try {
      const jobs = await tickets.listJobs(batchId);
      const latest = jobs[jobs.length - 1];
      if (latest === undefined) {
        return null;
      }
      return {
        state: latest.state,
        printedAt: latest.printedAt?.toISOString() ?? null,
        failureReason: latest.failureReason ?? null,
      };
    } catch (error) {
      logger.error(
        { err: error, batchId, reason: describeFailure(error) },
        "the print state could not be read",
      );
      return {
        state: "FAILED",
        printedAt: null,
        failureReason: describeFailure(error),
      };
    }
  }

  /**
   * The consumption posting of a finished batch.
   *
   * It is built from the **records**, so what is posted to the outside system is what was weighed.
   * The kind of each component comes from the session's recipe snapshot, because the outside system
   * states the quantities of dyes in grams and of auxiliaries in kilograms.
   */
  function postingFor(
    session: WeighingSession,
    summary: CompletionSummary,
  ): {
    batchId: string;
    components: {
      code: string;
      kind: OrgatexComponentKind;
      actualMg: ReturnType<typeof quantityFromMilligrams>;
    }[];
  } {
    const kinds = new Map<string, OrgatexComponentKind>();
    for (const component of session.components) {
      kinds.set(
        component.chemicalId,
        component.kind === "AUXILIARY" ? "AUXILIARY" : "DYE",
      );
    }
    return {
      batchId: session.batchId,
      components: summary.components.map((component) => ({
        code: component.chemicalId,
        kind: kinds.get(component.chemicalId) ?? "DYE",
        actualMg: quantityFromMilligrams(component.actualMg),
      })),
    };
  }

  /**
   * The plain summary the ticket is built from.
   *
   * The order number, the machine and the shade come from the outside system's own description of
   * the batch. A batch the outside system no longer knows is still printable: the fields fall back
   * to empty text, because a finished batch must not fail to print because the outside system is
   * down.
   */
  async function ticketSummaryFor(
    session: WeighingSession,
    summary: CompletionSummary,
  ): Promise<TicketSummary> {
    let orderNumber = "";
    let machine = "";
    let shade = "";

    try {
      const batches = await orgatex.getAllBatches();
      const batch = batches.find(
        (candidate) => candidate.batchId === session.batchId,
      );
      if (batch !== undefined) {
        orderNumber = batch.orderNumber;
        machine = batch.machine;
        shade = batch.shade;
      }
    } catch (error) {
      logger.error(
        {
          err: error,
          batchId: session.batchId,
          reason: describeFailure(error),
        },
        "the batch could not be read from the outside system for the ticket",
      );
    }

    return {
      batchId: session.batchId,
      orderNumber,
      machine,
      shade,
      date: summary.completedAt,
      operator: summary.operatorName,
      batchStatus: "WEIGHED",
      components: summary.components.map((component) => ({
        name: component.name,
        kind: component.kind === "AUXILIARY" ? "AUXILIARY" : "DYE",
        targetMg: quantityFromMilligrams(component.targetMg),
        actualMg: quantityFromMilligrams(component.actualMg),
      })),
      // The override is what the ticket's status line is built from, so a batch that was accepted
      // on a judgement never claims that every component was within tolerance.
      ...(summary.overrides[0] === undefined
        ? {}
        : {
            override: {
              reason: summary.overrides[0].reason,
              authorizedBy: summary.overrides[0].supervisorName,
            },
          }),
    };
  }

  /**
   * Posts the consumption to the outside system.
   *
   * A failure is caught here, not passed on: the batch is already weighed, and a posting that
   * cannot be made right now is a pending write-back, not a failed batch. The write-back service
   * keeps what the retry needs.
   */
  async function postConsumption(
    session: WeighingSession,
    summary: CompletionSummary,
  ): Promise<SummaryWriteback> {
    try {
      const result = await writeback.postConsumption(
        session.sessionId,
        postingFor(session, summary),
      );
      return {
        state: result.state,
        confirmedAt: result.confirmedAt?.toISOString() ?? null,
        failureReason: result.failureReason ?? null,
      };
    } catch (error) {
      const reason = describeFailure(error);
      logger.error(
        { err: error, batchId: session.batchId, reason },
        "the consumption could not be posted to the outside system",
      );
      return { state: "PENDING", confirmedAt: null, failureReason: reason };
    }
  }

  /**
   * Advances the outside system's state of the batch to `WEIGHED`.
   *
   * It happens **after** the consumption posting, so the outside system never says `WEIGHED` for a
   * batch it has no consumption for. A refused advance is caught and logged: the weighing was done,
   * and the write-back's own retry carries the rest.
   */
  async function advanceStatus(batchId: string): Promise<void> {
    try {
      await orgatexWrite.updateBatchStatus(batchId, "WEIGHED");
    } catch (error) {
      logger.error(
        { err: error, batchId, reason: describeFailure(error) },
        "the batch status could not be advanced to WEIGHED",
      );
    }
  }

  /**
   * Prints the ticket.
   *
   * The print job service catches the printer's own failure and answers `FAILED`, so a printer
   * that is down is a failed print and never a failed batch.
   */
  async function printTicket(
    session: WeighingSession,
    summary: CompletionSummary,
  ): Promise<SummaryPrint> {
    try {
      const result = await tickets.print(
        await ticketSummaryFor(session, summary),
        session.sessionId,
      );
      return {
        state: result.state,
        printedAt: result.printedAt?.toISOString() ?? null,
        failureReason: result.failureReason ?? null,
      };
    } catch (error) {
      const reason = describeFailure(error);
      logger.error(
        { err: error, batchId: session.batchId, reason },
        "the ticket could not be printed",
      );
      return { state: "FAILED", printedAt: null, failureReason: reason };
    }
  }

  return {
    async completeSession(sessionId) {
      const session = await read(sessionId);

      // The records are checked before anything is written: a batch is never completed on the
      // strength of a weighing that was never recorded.
      await assertRecordsExist(session);

      const completed = completeSession(
        session,
        new Date(clock.now()).toISOString(),
      );

      // The session is saved **before** the outside systems are asked anything. The weighing is the
      // station's own work; the write-back and the print are requests to other systems, and neither
      // of them may undo a completed batch.
      if (completed !== session) {
        await sessions.save(completed);
      }

      const stored = await records.findBySessionId(completed.sessionId);
      const summary = buildSummary(completed, stored, {
        writeback: null,
        print: null,
      });

      // The consumption is posted first, the status is advanced after it, and the ticket is
      // printed last. The order is what keeps the outside system from saying `WEIGHED` for a batch
      // it has no consumption for.
      const writebackState = await postConsumption(completed, summary);
      await advanceStatus(completed.batchId);
      const printState = await printTicket(completed, summary);

      logger.info(
        {
          sessionId: completed.sessionId,
          batchId: completed.batchId,
          componentCount: summary.components.length,
          totalDispensedMg: summary.totalDispensedMg,
          allWithinTolerance: summary.allWithinTolerance,
          writebackState: writebackState.state,
          printState: printState.state,
        },
        "the batch was completed",
      );

      return {
        session: completed,
        summary: {
          ...summary,
          writeback: writebackState,
          print: printState,
        },
        writeback: writebackState,
        print: printState,
      };
    },

    async getSummary(sessionId) {
      const session = await read(sessionId);
      const stored = await records.findBySessionId(session.sessionId);
      const facts = await factsFor(session.batchId);
      return buildSummary(session, stored, facts);
    },

    async getBatchSummary(batchId) {
      const stored = await records.findByBatchId(batchId);
      if (stored.length === 0) {
        throw batchSummaryNotFound(batchId);
      }
      // The records name the session the weighing happened in, so a batch that was weighed in a
      // session the reader has never opened still has a summary.
      const sessionId = stored[0]?.sessionId ?? "";
      const session = await read(sessionId);
      const facts = await factsFor(batchId);
      return buildSummary(session, stored, facts);
    },
  };
}
