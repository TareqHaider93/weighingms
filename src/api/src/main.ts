import { fileURLToPath } from "node:url";

import { config as loadEnvFile } from "dotenv";

import { createApp } from "./app";
import { createAuditService } from "./audit/audit-service";
import { PrismaAuditRepository } from "./audit/prisma-audit-repository";
import { createAuthService } from "./auth/auth-service";
import { createPinHasher } from "./auth/pin-hasher";
import { PrismaOperatorRepository } from "./auth/prisma-operator-repository";
import { PrismaSessionRepository } from "./auth/prisma-session-repository";
import { createSupervisorAuthorizer } from "./auth/supervisor-authorization";
import { createBatchQueueService } from "./batches/batch-queue-service";
import { createBatchSelectionService } from "./batches/batch-selection";
import { loadConfig } from "./config/config";
import { createContainerService } from "./containers/container-service";
import { PrismaContainerRepository } from "./containers/prisma-container-repository";
import { createConfigurationService } from "./configuration/configuration-service";
import { PrismaConfigurationRepository } from "./configuration/prisma-configuration-repository";
import {
  createDeviceStatusService,
  createRealStatusTimer,
} from "./devices/device-status-service";
import { createLogger } from "./logging/logger";
import { createOrgatexClient } from "./orgatex/orgatex-client";
import { checkDatabaseHealth } from "./persistence/health";
import { createPrismaClient } from "./persistence/prisma-client";
import { createPrinterClient } from "./printer/printer-client";
import { createScaleClient } from "./scales/scale-client";
import { createScaleService } from "./scales/scale-service";
import {
  createWeightStream,
  createRealStreamTimer,
} from "./scales/weight-stream";
import { createScannerClient } from "./scanner/scanner-client";
import { createScannerService } from "./scanner/scanner-service";
import { createScanStream } from "./scanner/scan-stream";
import { createSupervisorService } from "./supervision/supervisor-service";
import { createPrintJobService } from "./tickets/print-job-service";
import { InMemoryPrintJobRepository } from "./tickets/testing/in-memory-print-job-repository";
import { InMemoryPendingWritebackRepository } from "./writeback/testing/in-memory-pending-writeback-repository";
import { InMemoryWritebackConfirmationRepository } from "./writeback/testing/in-memory-writeback-confirmation-repository";
import { createWritebackService } from "./writeback/writeback-service";
import { PrismaWeighingRecordRepository } from "./weighing-session/prisma-weighing-record-repository";
import { PrismaWeighingSessionRepository } from "./weighing-session/prisma-weighing-session-repository";
import { createCompletionService } from "./weighing-session/weighing-session-completion-service";
import { createWeighingSessionService } from "./weighing-session/weighing-session-service";

// The repository keeps a single .env at its root.
loadEnvFile({ path: fileURLToPath(new URL("../../../.env", import.meta.url)) });

const config = loadConfig();
const logger = createLogger({
  level: config.logLevel,
  nodeEnv: config.nodeEnv,
});
const prisma = createPrismaClient(config.databaseUrl);

const auth = createAuthService({
  operators: new PrismaOperatorRepository(prisma),
  sessions: new PrismaSessionRepository(prisma),
  hasher: createPinHasher(),
  clock: { now: () => new Date() },
  sessionTtlMinutes: config.sessionTtlMinutes,
});

// The supervisor authoriser: the check behind the override of an out-of-tolerance weighing
// (FR-26). It uses the same operator repository, the same PIN hasher and the same clock as the
// sign-in, and it keeps nothing: every privileged action asks for a fresh PIN.
const supervisorAuthorizer = createSupervisorAuthorizer({
  operators: new PrismaOperatorRepository(prisma),
  hasher: createPinHasher(),
  clock: { now: () => new Date() },
  logger,
});

const audit = createAuditService({
  repository: new PrismaAuditRepository(prisma),
  clock: { now: () => new Date() },
});

const containers = createContainerService({
  containers: new PrismaContainerRepository(prisma),
});

const configuration = createConfigurationService({
  repository: new PrismaConfigurationRepository(prisma),
  logger,
});

// The adapter to the outside OrgaTEX system. The batch queue is its first consumer.
const orgatex = createOrgatexClient({ baseUrl: config.orgatexBaseUrl });
logger.info(
  { orgatexBaseUrl: config.orgatexBaseUrl },
  "OrgaTEX adapter configured",
);

// The sessions are stored in one place and read by three modules: the weighing session, which
// owns the rules, the batch queue, which shows the operator which batches have an open session
// (FR-44), and the completion, which reads the finished session to summarise it (FR-30). The queue
// asks the repository's port and learns nothing about the session's rules.
const sessionStore = new PrismaWeighingSessionRepository(prisma);

const batches = createBatchQueueService({ orgatex, sessions: sessionStore });

// The adapter to the scale device side. The live weight stream polls it and pushes each reading on,
// which is what keeps the displayed weight inside the 200 ms bound (NFR-01).
const scale = createScaleClient({ baseUrl: config.scaleBaseUrl });
logger.info({ scaleBaseUrl: config.scaleBaseUrl }, "Scale adapter configured");

const weightStream = createWeightStream({
  scale,
  clock: { now: () => Date.now() },
  timer: createRealStreamTimer(),
});

const scales = createScaleService({
  scale,
  stream: weightStream,
  // The calibration block is written through the audit service, so a refusal on an uncalibrated
  // scale leaves a record (FR-13).
  audit,
  clock: { now: () => new Date() },
});

// The adapter to the scanner device side. The scan stream polls it and hands the scans on in the
// device's own order, so two scans in quick succession arrive in order.
const scannerDevice = createScannerClient({
  baseUrl: config.scannerBaseUrl,
});
logger.info(
  { scannerBaseUrl: config.scannerBaseUrl },
  "scanner adapter configured",
);

const scanStream = createScanStream({
  scanner: scannerDevice,
  clock: { now: () => Date.now() },
});

const scanner = createScannerService({ stream: scanStream });

// The batch selection: the batch the operator is working on and the recipe that goes with it. It reads
// through the same OrgaTEX adapter as the queue, and it takes the queue's own start check for the
// eligibility rule, so there is one answer to "may this batch be started".
const batchSelection = createBatchSelectionService({
  orgatex,
  queue: batches,
  clock: { now: () => Date.now() },
});

// The station selects a batch by itself when the operator scans its card: the device delivers the scan and
// the station acts on it, so the operator does not have to do anything. A scan of another kind of label is
// recorded and ignored — what a dyestuff barcode means is another unit's business.
scanner.watch(
  (scanned) => {
    void batchSelection.handleScan(scanned.event);
  },
  () => {
    // A scan the station could not read is reported by the device status strip. The selection service has
    // nothing to add: it only acts on scans it understood.
  },
);

// The adapter to the printer. The ticket is built on this side and printed on the other one.
const printer = createPrinterClient({ baseUrl: config.printerBaseUrl });
logger.info(
  { printerBaseUrl: config.printerBaseUrl },
  "printer adapter configured",
);

// The device status aggregate: both scales, the scanner, the printer and the OrgaTEX link. It is
// held and refreshed on a timer, so the strip's read never calls a device and a device the station
// has stopped hearing from is shown as unknown rather than as ready.
const devices = createDeviceStatusService({
  scale,
  scanner: scannerDevice,
  printer,
  orgatex,
  clock: { now: () => Date.now() },
  timer: createRealStatusTimer(),
});
const stopDeviceStatus = devices.start();

// The printing side of the station: the ticket, the print job and the reprint.
const tickets = createPrintJobService({
  printer,
  jobs: new InMemoryPrintJobRepository(),
  audit,
  logger,
  clock: { now: () => new Date() },
});

// The write-back side of the OrgaTEX adapter: the consumption posting, the status updates and the
// pending item that survives an outage. The pending store is in memory until the durable one lands,
// and so is the confirmation store that remembers a posting the outside system took.
const writeback = createWritebackService({
  orgatex,
  pending: new InMemoryPendingWritebackRepository(),
  confirmations: new InMemoryWritebackConfirmationRepository(),
  logger,
  clock: { now: () => new Date() },
});

// The weighing session: the core domain. It reads the recipe through the same OrgaTEX adapter as
// the queue, takes the queue's own start check for the eligibility rule, and asks the adapter's
// write side to move the batch to WEIGHING once the session exists. The container master supplies
// the container and its tare, the station configuration supplies the scale threshold and the
// scale profiles, and the scale unit supplies the scale-side facts of the confirmation gate.
//
// The confirmed weighings go into their own store, which is append-only: a confirmed weighing can
// never be changed, and a correction is a new record that names the original. The audit service
// writes the ABANDON event of a quit and the OVERRIDE event of a supervisor override.
const weighingSession = createWeighingSessionService({
  sessions: sessionStore,
  records: new PrismaWeighingRecordRepository(prisma),
  orgatex,
  orgatexWrite: orgatex,
  queue: batches,
  clock: { now: () => Date.now() },
  containers,
  configuration,
  scales,
  // The supervisor override of an out-of-tolerance weighing (FR-26): the badge and PIN check and
  // the audit trail that records the exception.
  supervisorAuthorizer,
  audit,
});

// The completion of a weighing session and the summary that is read from it (FR-30, FR-31,
// FR-32). It shares the session store, the record store, the write-back and the printing side with
// the rest of the station, and it asks the outside system for the batch's own description only to
// fill the ticket.
const weighingSessionCompletion = createCompletionService({
  sessions: sessionStore,
  records: new PrismaWeighingRecordRepository(prisma),
  writeback,
  tickets,
  orgatexWrite: orgatex,
  orgatex,
  clock: { now: () => Date.now() },
  logger,
});

// The supervisor's two views (FR-45, FR-46): the progress of the batches and the exceptions of a
// period. They are read-only, they read the same stores as the rest of the station, and the
// period report speaks in the station's own calendar — so the zone is the configured one and not
// the server's.
const supervisor = createSupervisorService({
  orgatex,
  sessions: new PrismaWeighingSessionRepository(prisma),
  records: new PrismaWeighingRecordRepository(prisma),
  writeback,
  audit,
  timeZone: config.stationTimeZone,
});

const app = createApp({
  logger,
  exposeStack: config.nodeEnv !== "production",
  healthCheck: () =>
    checkDatabaseHealth(() => prisma.$runCommandRaw({ ping: 1 })),
  auth,
  audit,
  containers,
  configuration,
  batches,
  batchSelection,
  writeback,
  scales,
  scanner,
  devices,
  tickets,
  weighingSession,
  weighingSessionCompletion,
  supervisor,
});

const server = app.listen(config.apiPort, () => {
  logger.info({ port: config.apiPort }, "WeighingMS API listening");
});

function shutdown(signal: string): void {
  logger.info({ signal }, "shutting down");
  weightStream.stopAll();
  scanner.stopAll();
  stopDeviceStatus();
  server.close(() => {
    void prisma.$disconnect().finally(() => {
      process.exit(0);
    });
  });
}

process.on("SIGINT", () => {
  shutdown("SIGINT");
});
process.on("SIGTERM", () => {
  shutdown("SIGTERM");
});
