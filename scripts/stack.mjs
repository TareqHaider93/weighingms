#!/usr/bin/env node
/**
 * The WeighingMS local stack: one command to bring the whole station up, one to take it down.
 *
 *   node scripts/stack.mjs up      # database, dummy devices, API, web — and hold, until Ctrl-C
 *   node scripts/stack.mjs start   # the same, but return at once and leave it running
 *   node scripts/stack.mjs down    # stop the processes, leave the database running
 *   node scripts/stack.mjs stop    # stop everything, database included
 *   node scripts/stack.mjs status  # what is running
 *
 * The stack is four things, in this order, because each depends on the one before it:
 *
 *   1. MongoDB          a single-node replica set, in Docker, on 27017
 *   2. Dummy services   the OrgaTEX, the scales, the scanner and the printer, on 4100
 *   3. The API          Express, on 4000
 *   4. The web app      Vite, on 5173
 *
 * The API needs the database and the dummy services; the web app needs the API. So the stack is
 * started in that order and each step is waited for before the next one starts — a station that
 * comes up in the wrong order is a station that fails in a confusing way.
 *
 * **Stopping is the point.** Ctrl-C on this script stops every child it started, and nothing else.
 * The children are spawned detached on Unix so they can be killed as a process group, and with
 * `taskkill /T` on Windows so the whole tree goes.
 *
 * The two node services are started **without** `tsx watch`, deliberately. `tsx watch` supervises
 * the server and restarts it whenever a source file changes, so it happily resurrects a server
 * that was told to stop — and its supervisor can survive the kill, leaving an orphan holding port
 * 4000 that the next `up` then refuses to start over. The stack supervises the lifecycle itself,
 * so the plain `start` entry points are what it wants. For hot reloading while editing, run the
 * services by hand with `pnpm --filter @weighingms/api dev` instead.
 */

import { spawn } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { connect } from "node:net";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");
const RUN_DIR = join(ROOT, ".stack");
const PID_FILE = join(RUN_DIR, "stack.json");
const LOG_DIR = join(RUN_DIR, "logs");

const IS_WINDOWS = process.platform === "win32";

/** What each service is, and how to tell when it is ready. */
const SERVICES = [
  {
    name: "dummy",
    label: "Dummy services",
    cwd: join(ROOT, "src", "api"),
    command: "pnpm",
    args: ["dummy:start"],
    port: 4100,
    readyHint: "the OrgaTEX, scales, scanner and printer",
  },
  {
    name: "api",
    label: "API",
    cwd: join(ROOT, "src", "api"),
    command: "pnpm",
    args: ["start"],
    port: 4000,
    readyHint: "the WeighingMS API",
  },
  {
    name: "web",
    label: "Web app",
    cwd: join(ROOT, "src", "web"),
    command: "pnpm",
    args: ["dev"],
    port: 5173,
    readyHint: "the operator terminal",
  },
];

const COMPOSE = join(ROOT, "docker-compose.yml");
const API_PORT = Number(process.env["API_PORT"] ?? 4000);
const DUMMY_PORT = Number(process.env["DUMMY_SERVICES_PORT"] ?? 4100);
const WEB_PORT = 5173;
const MONGO_PORT = 27017;

/* ------------------------------------------------------------------ helpers */

function say(message) {
  process.stdout.write(`${message}\n`);
}

function fail(message) {
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
}

/**
 * True when something is already listening on the port.
 *
 * The check **connects** rather than binding a listener: a listener on the same port would fail
 * with EADDRINUSE only if the other socket is bound to the same address, and — more to the point —
 * binding our own listener and closing it proves nothing about whether the other process is
 * accepting connections. Connecting asks the question we actually care about.
 *
 * The host is `localhost`, not `127.0.0.1`, because the services do not all bind the same way:
 * Vite binds to the IPv6 loopback (`::1`) and Mongo to the IPv4 one. `localhost` resolves to
 * whichever the service actually bound to, so one probe covers both.
 */
function portInUse(port) {
  return new Promise((resolvePromise) => {
    const socket = connect({ host: "localhost", port });
    const settle = (result) => {
      socket.destroy();
      resolvePromise(result);
    };
    socket.setTimeout(1000);
    socket.once("connect", () => settle(true));
    socket.once("timeout", () => settle(false));
    socket.once("error", () => settle(false));
  });
}

/** Waits for the port to accept a connection. */
async function waitForPort(port, timeoutMs, label) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await portInUse(port)) {
      return true;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  fail(
    `Timed out after ${timeoutMs / 1000}s waiting for ${label} on port ${port}.`,
  );
  return false;
}

/**
 * Runs a command and resolves with its exit code; never throws.
 *
 * On Windows `pnpm` is a `.cmd` shim that Node cannot execute directly, so the shell is used for
 * it. The arguments are always fixed constants — never anything read from the environment or a
 * file — so nothing can be injected through them.
 */
function run(command, args, options = {}) {
  return new Promise((resolvePromise) => {
    const child = spawn(command, args, {
      stdio: "inherit",
      shell: IS_WINDOWS,
      ...options,
    });
    child.on("error", () => resolvePromise(1));
    child.on("close", (code) => resolvePromise(code ?? 1));
  });
}

/** Runs a command and resolves with its stdout and stderr. */
function capture(command, args, options = {}) {
  return new Promise((resolvePromise) => {
    const child = spawn(command, args, {
      stdio: ["ignore", "pipe", "pipe"],
      shell: IS_WINDOWS,
      ...options,
    });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", () => resolvePromise({ code: 1, out, err }));
    child.on("close", (code) => resolvePromise({ code: code ?? 1, out, err }));
  });
}

/* -------------------------------------------------------------- the children */

/**
 * Starts one service and records its pid.
 *
 * On Unix the child is spawned **detached**, which puts it in its own process group — that is what
 * lets one signal reach the whole tree, so `tsx watch` does not leave a grandchild holding the
 * port. On Windows there are no process groups, so `taskkill /T` is used to kill the tree instead.
 */
function startService(service) {
  const logPath = join(LOG_DIR, `${service.name}.log`);
  const log = openSync(logPath, "a");

  const child = spawn(service.command, service.args, {
    cwd: service.cwd,
    detached: !IS_WINDOWS,
    stdio: ["ignore", log, log],
    env: { ...process.env, FORCE_COLOR: "1" },
    // On Windows `pnpm` is a `.cmd` shim, which Node cannot execute without a shell. The shell is
    // used **only** for that shim, and the arguments are fixed constants — never anything read
    // from the environment or a file — so nothing can be injected through them.
    shell: IS_WINDOWS,
  });

  child.unref();
  return { pid: child.pid, logPath };
}

/** Kills a process tree. Returns true when the tree is gone. */
function killTree(pid) {
  if (!pid) {
    return true;
  }
  if (IS_WINDOWS) {
    // /T kills the tree, /F forces it.
    spawn("taskkill", ["/pid", String(pid), "/T", "/F"], {
      stdio: "ignore",
      shell: true,
    });
    return true;
  }
  try {
    // The negative pid signals the whole process group.
    process.kill(-pid, "SIGTERM");
  } catch {
    try {
      process.kill(pid, "SIGTERM");
    } catch {
      return true; // already gone
    }
  }
  return true;
}

/**
 * Finds the pid of the process listening on a port, or null if the port is free.
 *
 * On Windows the pid recorded in the state file is the `cmd.exe` wrapper that `shell: true` puts
 * between us and the real server, and that wrapper's children get re-parented when it dies. So
 * killing the recorded pid can leave the actual `node.exe` still holding the port — which is how a
 * stopped stack left orphans behind. Asking the OS who holds the port finds the process that
 * actually matters, whatever the recorded pid says.
 */
async function pidOnPort(port) {
  if (!IS_WINDOWS) {
    return null; // the detached process group is enough on Unix
  }
  const result = await capture("netstat", ["-ano", "-p", "tcp"]);
  if (result.code !== 0) {
    return null;
  }
  for (const line of result.out.split(/\r?\n/)) {
    if (!line.includes("LISTENING")) {
      continue;
    }
    const columns = line.trim().split(/\s+/);
    if (columns.length < 5) {
      continue;
    }
    const local = columns[1] ?? "";
    const [, localPort] = local.split(":");
    if (Number(localPort) !== port) {
      continue;
    }
    const pid = Number(columns[4]);
    if (Number.isInteger(pid) && pid > 0) {
      return pid;
    }
  }
  return null;
}

/** Waits until the pid is no longer running. */
function waitForExit(pid, timeoutMs = 8000) {
  return new Promise((resolvePromise) => {
    if (!pid) {
      resolvePromise(true);
      return;
    }
    const deadline = Date.now() + timeoutMs;
    const check = () => {
      try {
        process.kill(pid, 0);
      } catch {
        resolvePromise(true);
        return;
      }
      if (Date.now() > deadline) {
        resolvePromise(false);
        return;
      }
      setTimeout(check, 200);
    };
    check();
  });
}

/* ------------------------------------------------------------ the state file */

function readState() {
  if (!existsSync(PID_FILE)) {
    return { services: [] };
  }
  try {
    return JSON.parse(readFileSync(PID_FILE, "utf8"));
  } catch {
    return { services: [] };
  }
}

function writeState(state) {
  mkdirSync(RUN_DIR, { recursive: true });
  writeFileSync(PID_FILE, `${JSON.stringify(state, null, 2)}\n`);
}

function clearState() {
  if (existsSync(PID_FILE)) {
    writeFileSync(PID_FILE, `{ "services": [] }\n`);
  }
}

/* ------------------------------------------------------------------- up */

async function bringUp({ hold = true } = {}) {
  mkdirSync(LOG_DIR, { recursive: true });

  const state = readState();
  state.services = state.services.filter((s) => {
    if (!s.pid) {
      return false;
    }
    try {
      process.kill(s.pid, 0);
      return true; // still running
    } catch {
      return false; // gone
    }
  });

  const already = new Set(state.services.map((s) => s.name));

  /* 1. the database */
  say("Starting MongoDB (Docker)...");
  const compose = await capture("docker", [
    "compose",
    "-f",
    COMPOSE,
    "up",
    "-d",
    "--wait",
  ]);
  if (compose.code !== 0) {
    fail("Docker could not start MongoDB.");
    if (compose.err.trim()) {
      fail(compose.err.trim());
    }
    fail("Is Docker Desktop running? The stack needs it for the database.");
    await takeDown({ database: true });
    return;
  }
  if (!already.has("mongo")) {
    state.services.push({
      name: "mongo",
      pid: null,
      label: "MongoDB",
      port: MONGO_PORT,
      logPath: null,
    });
  }

  /* the schema, so the API has something to talk to */
  say("Waiting for MongoDB to accept connections...");
  const mongoReady = await waitForPort(MONGO_PORT, 60_000, "MongoDB");
  if (!mongoReady) {
    await takeDown({ database: true });
    return;
  }

  say("Applying the database schema...");
  const push = await capture(
    "pnpm",
    ["--filter", "@weighingms/api", "db:push"],
    {
      cwd: ROOT,
    },
  );
  if (push.code !== 0) {
    fail("The database schema could not be applied.");
    const detail = (push.err || push.out).trim();
    if (detail) {
      fail(detail);
    }
    await takeDown({ database: true });
    return;
  }

  /* 2, 3 and 4 — the three node processes, in dependency order */
  for (const service of SERVICES) {
    const port = portOf(service);
    if (already.has(service.name)) {
      say(`${service.label} is already running.`);
      continue;
    }
    if (await portInUse(port)) {
      fail(
        `Port ${port} is already in use, so ${service.label} was not started. ` +
          `Something else is holding it — stop it first, or the stack will not behave.`,
      );
      await takeDown({ database: true });
      return;
    }

    say(`Starting ${service.label} (port ${port})...`);
    const started = startService(service);
    state.services.push({
      ...started,
      label: service.label,
      port,
    });
    writeState(state);

    const ready = await waitForPort(port, 60_000, service.readyHint);
    if (!ready) {
      say(`The log for ${service.label} is at ${started.logPath}`);
      await takeDown({ database: true });
      return;
    }
    say(`  ${service.label} is up on port ${port}.`);
  }

  writeState(state);

  say("");
  say("The station is up.");
  say(`  Operator terminal   http://localhost:${WEB_PORT}`);
  say(`  API                 http://localhost:${API_PORT}`);
  say(`  Dummy services      http://localhost:${DUMMY_PORT}`);
  say(`  MongoDB             localhost:${MONGO_PORT}`);

  if (!hold) {
    /* The children are spawned detached, so they outlive this script on their own. The stack is
     * therefore already running when this returns — there is nothing left to wait for, and waiting
     * would only tie the stack to the shell that started it. */
    say("");
    say("The stack is running in the background.");
    say("Run `pnpm stack:status` to see it, and `pnpm stack:down` to stop it.");
    return;
  }

  say("");
  say("Press Ctrl-C to stop everything.");

  /* Wait for a signal. The children are detached, so this script has to stop them itself —
   * otherwise Ctrl-C would leave a `tsx watch` holding port 4000 and the next `up` would fail. */
  await new Promise((resolvePromise) => {
    const onSignal = (signal) => {
      say("");
      say(`Received ${signal}. Stopping the stack...`);
      resolvePromise();
    };
    process.on("SIGINT", () => onSignal("SIGINT"));
    process.on("SIGTERM", () => onSignal("SIGTERM"));
  });

  await takeDown({ database: false });
  say("The application processes are stopped. MongoDB is still running.");
  say("Run `pnpm stack:stop` to stop the database too.");
}

function portOf(service) {
  if (service.name === "api") {
    return API_PORT;
  }
  if (service.name === "dummy") {
    return DUMMY_PORT;
  }
  return WEB_PORT;
}

/* ----------------------------------------------------------------- down */

async function takeDown({ database = false } = {}) {
  const state = readState();
  const services = state.services.filter((s) => s.name !== "mongo");

  // Stop in reverse order: the web app first, then the API, then the devices.
  for (const service of services.reverse()) {
    if (!service.pid) {
      continue;
    }
    say(`Stopping ${service.label}...`);
    killTree(service.pid);
    const gone = await waitForExit(service.pid);
    if (!gone) {
      say(`  ${service.label} did not stop; forcing it.`);
      killTree(service.pid);
    }
  }

  // The recorded pid is the shell wrapper on Windows, so the real server may still be holding its
  // port. Ask the OS who holds each port and kill that, or the next `up` refuses to start.
  for (const service of SERVICES) {
    const port = portOf(service);
    const holder = await pidOnPort(port);
    if (holder) {
      say(`Releasing port ${port} (pid ${holder})...`);
      killTree(holder);
    }
  }

  clearState();

  if (database) {
    say("Stopping MongoDB...");
    await run("docker", ["compose", "-f", COMPOSE, "down"], { cwd: ROOT });
  }
}

/* ---------------------------------------------------------------- status */

async function status() {
  const state = readState();
  say("Service".padEnd(20) + "Port".padEnd(8) + "State");
  say("-".repeat(46));

  for (const service of SERVICES) {
    const port = portOf(service);
    const up = await portInUse(port);
    say(
      service.label.padEnd(20) +
        String(port).padEnd(8) +
        (up ? "listening" : "stopped"),
    );
  }

  const mongoUp = await portInUse(MONGO_PORT);
  say(
    "MongoDB".padEnd(20) +
      String(MONGO_PORT).padEnd(8) +
      (mongoUp ? "listening" : "stopped"),
  );

  const running = state.services.filter((s) => s.pid).length;
  say("");
  say(`${running} managed process(es) recorded in ${PID_FILE}`);
}

/* ------------------------------------------------------------------ main */

const command = process.argv[2] ?? "up";

switch (command) {
  case "up":
    await bringUp();
    break;
  case "start":
    await bringUp({ hold: false });
    break;
  case "down":
    await takeDown({ database: false });
    say("The application processes are stopped. MongoDB is still running.");
    break;
  case "stop":
    await takeDown({ database: true });
    say("Everything is stopped.");
    break;
  case "status":
    await status();
    break;
  default:
    fail(`Unknown command "${command}". Use up, start, down, stop or status.`);
    process.exitCode = 1;
}
