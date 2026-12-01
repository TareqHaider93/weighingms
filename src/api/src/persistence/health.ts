export interface HealthStatus {
  status: "ok" | "unavailable";
  reason?: string;
}

/**
 * Runs a database ping and reports whether the database is reachable within the timeout.
 * It never throws: an unreachable database is a normal "unavailable" result.
 */
export async function checkDatabaseHealth(
  ping: () => Promise<unknown>,
  timeoutMs = 2000,
): Promise<HealthStatus> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`timed out after ${timeoutMs.toString()} ms`));
    }, timeoutMs);
  });

  try {
    await Promise.race([ping(), timeout]);
    return { status: "ok" };
  } catch (error) {
    return {
      status: "unavailable",
      reason: error instanceof Error ? error.message : "unknown error",
    };
  } finally {
    clearTimeout(timer);
  }
}
