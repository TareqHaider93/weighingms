import type { TicketRequest } from "./ticket-request";

/** The state of a print job. The dummy printer only ever reaches `PRINTED`. */
export type PrintStatus = "PRINTED";

export interface PrintJob {
  jobId: string;
  status: PrintStatus;
  batchId: string;
  ticket: string;
  printedAt: string;
}

export interface PrintStoreOptions {
  now: () => Date;
}

export interface PrintStore {
  /** Prints a ticket and returns the job. */
  print(ticket: TicketRequest, rendered: string): PrintJob;
  /** The jobs that were printed, oldest first. */
  list(): PrintJob[];
  find(jobId: string): PrintJob | undefined;
  /** False while the dummy printer is unavailable, so the routes can refuse to serve it. */
  isAvailable(): boolean;
  /** Makes the dummy printer available or unavailable. */
  setAvailable(isAvailable: boolean): void;
  reset(): void;
}

/**
 * The print jobs of the dummy printer, in memory. The jobs are kept so the simulator panel can show
 * what was printed and so a second press of Print can be told from the first.
 */
export function createPrintStore({ now }: PrintStoreOptions): PrintStore {
  let jobs: PrintJob[] = [];
  let counter = 0;
  let isAvailable = true;

  return {
    print(ticket, rendered) {
      counter += 1;
      const job: PrintJob = {
        jobId: `PRINT-${String(counter).padStart(4, "0")}`,
        status: "PRINTED",
        batchId: ticket.batchId,
        ticket: rendered,
        printedAt: now().toISOString(),
      };
      jobs.push(job);
      return job;
    },
    list: () => [...jobs],
    find: (jobId) => jobs.find((job) => job.jobId === jobId),
    isAvailable: () => isAvailable,
    setAvailable(nextIsAvailable) {
      isAvailable = nextIsAvailable;
    },
    reset() {
      jobs = [];
      counter = 0;
      isAvailable = true;
    },
  };
}
