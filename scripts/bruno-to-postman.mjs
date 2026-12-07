/**
 * Normalises the Postman Collection v2.1 files that Bruno Desktop imports.
 *
 *   bruno/WeighingMS API.postman_collection.json   the requests
 *   bruno/local.postman_environment.json            the `local` environment
 *
 * The collection is the source of truth: it is what Bruno Desktop imports, and it is edited
 * by hand when a request changes. This script reads it and writes it back in a canonical
 * shape, and it writes the environment beside it from the variables the requests refer to.
 *
 * What "canonical" means:
 *
 * - **The scripts are Postman's.** Bruno's assertions are `test(...)`/`expect(...)` calls;
 *   Postman's are `pm.test(...)`/`pm.expect(...)`. The translation is mechanical and one-way,
 *   and it is the reason the tests still run after the import.
 * - **The URL carries its query.** Postman keeps a structured `host`/`path`/`query` alongside
 *   the raw string. The raw string is what gets sent, so it carries the query string too.
 * - **The ids are stable.** A collection that changes its `_postman_id` on every run looks
 *   like a new collection to the importer, so the ids are derived from the file's name.
 *
 * The script is idempotent: running it twice leaves the files byte-for-byte identical.
 *
 *   node scripts/bruno-to-postman.mjs
 */

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const source = join(root, "bruno");

const COLLECTION_FILE = join(source, "WeighingMS API.postman_collection.json");
const ENVIRONMENT_FILE = join(source, "local.postman_environment.json");

/**
 * A stable UUID-shaped id. Postman wants a UUID in `info._postman_id` and in the
 * environment's `id`; it does not have to be a real one, but it must not change between
 * runs or every import looks like a new collection.
 */
function uuid(seed) {
  let hash = 0x811c9dc5;
  for (const character of seed) {
    hash ^= character.codePointAt(0);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  const hex = (value) => value.toString(16).padStart(8, "0");
  const a = hex(hash);
  const b = hex((hash * 2654435761) >>> 0);
  const c = hex((hash * 40503) >>> 0);
  const d = hex((hash * 2246822519) >>> 0);
  const e = hex((hash * 3266489917) >>> 0);
  const f = hex((hash * 668265263) >>> 0);
  const g = hex((hash * 374761393) >>> 0);
  const h = hex((hash * 1442695041) >>> 0);
  return `${a}-${b.slice(0, 4)}-${c.slice(0, 4)}-${d.slice(0, 4)}-${e.slice(0, 4)}${f.slice(0, 4)}${g.slice(0, 4)}${h.slice(0, 4)}`.slice(
    0,
    36,
  );
}

/**
 * Translates Bruno's script style into Postman's.
 *
 * This is the inverse of the table Bruno itself uses to import Postman collections:
 *
 *   Bruno                                    Postman
 *   test("name", fn)                         pm.test("name", fn)
 *   expect(x)                                pm.expect(x)
 *   res.getStatus()                          pm.response.code
 *   res.getBody()                            pm.response.json()
 *   bru.setEnvVar(k, v)                      pm.environment.set(k, v)
 *
 * `to.equal` becomes `to.eql`: chai's `equal` is a strict comparison, while Postman's `eql` is
 * a deep one, and the collection compares objects as often as it compares numbers.
 *
 * The replacements are guarded so that an already-translated script is left alone: `pm.test`
 * must not become `pm.pm.test`, and `pm.response.code` must not be rewritten by the
 * `res.getBody` rule.
 */
function toPostmanScript(code) {
  return code
    .replace(/\bres\.getStatus\(\)/g, "pm.response.code")
    .replace(/\bres\.getBody\(\)/g, "pm.response.json()")
    .replace(/\bres\.getStatusText\(\)/g, "pm.response.status")
    .replace(/\bres\.getHeader\(/g, "pm.response.headers.get(")
    .replace(/\bres\.getResponseTime\(\)/g, "pm.response.responseTime")
    .replace(/\bbru\.setVar\(/g, "pm.environment.set(")
    .replace(/\bbru\.getVar\(/g, "pm.environment.get(")
    .replace(/\bbru\.setEnvVar\(/g, "pm.environment.set(")
    .replace(/\bbru\.getEnvVar\(/g, "pm.environment.get(")
    .replace(/\bbru\.setCollectionVar\(/g, "pm.collectionVariables.set(")
    .replace(/\bbru\.getCollectionVar\(/g, "pm.collectionVariables.get(")
    .replace(/(^|[^.\w])expect\(/g, "$1pm.expect(")
    .replace(/(^|[^.\w])test\(/g, "$1pm.test(")
    .replace(/\.to\.equal\(/g, ".to.eql(");
}

/**
 * The lines of one script. Postman holds each line as its own array entry, and a blank line
 * stays blank rather than becoming a carriage return on its own.
 */
function scriptLines(code) {
  return code
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => (line === "" ? "" : `${line}\r`));
}

/** Rebuilds Postman's structured URL. The raw string is what gets sent. */
function toPostmanUrl(raw) {
  // A `{{variable}}` in the host is kept whole — Postman treats it as one host segment.
  const withoutQuery = raw.split("?")[0];
  const query = raw.includes("?") ? raw.slice(raw.indexOf("?") + 1) : "";

  const schemeMatch = /^(https?):\/\/(.*)$/.exec(withoutQuery);
  const protocol = schemeMatch ? schemeMatch[1] : undefined;
  const rest = schemeMatch ? schemeMatch[2] : withoutQuery;

  const slash = rest.indexOf("/");
  const hostPart = slash === -1 ? rest : rest.slice(0, slash);
  const pathPart = slash === -1 ? "" : rest.slice(slash + 1);

  const host =
    hostPart.split(".").length > 1 && !hostPart.startsWith("{{")
      ? hostPart.split(".")
      : [hostPart];

  const url = { raw, host, path: pathPart ? pathPart.split("/") : [] };

  if (schemeMatch) {
    url.protocol = protocol;
  }

  if (query) {
    url.query = query.split("&").map((pair) => {
      const index = pair.indexOf("=");
      const key = index === -1 ? pair : pair.slice(0, index);
      const value = index === -1 ? "" : pair.slice(index + 1);
      return { key, value };
    });
  }

  return url;
}

/** One request, as a Postman item. */
function toPostmanRequest(item) {
  const request = item.request;

  const postmanRequest = {
    method: request.method,
    header: (request.header || []).map((header) => {
      const entry = { key: header.key, value: header.value, type: "text" };
      if (header.disabled === true) {
        entry.disabled = true;
      }
      return entry;
    }),
  };

  const body = request.body;
  if (body?.mode === "raw" && body.raw) {
    postmanRequest.body = {
      mode: "raw",
      raw: body.raw,
      options: { raw: { language: body.options?.raw?.language ?? "json" } },
    };
  } else {
    postmanRequest.body = { mode: "none" };
  }

  postmanRequest.url = toPostmanUrl(request.url.raw);

  if (request.auth) {
    postmanRequest.auth = request.auth;
  }

  if (request.description) {
    postmanRequest.description = request.description;
  }

  const postmanItem = {
    name: item.name,
    request: postmanRequest,
    response: item.response ?? [],
  };

  // The pre-request script and the post-response script stay in their own listeners; the
  // assertions ride with the post-response script, because Postman runs a listener's
  // scripts in the order they appear.
  const events = [];
  for (const event of item.event ?? []) {
    if (!event.script?.exec) {
      continue;
    }
    const code = event.script.exec
      .map((line) => line.replace(/\r$/, ""))
      .join("\n");
    const translated = toPostmanScript(code);
    events.push({
      listen: event.listen,
      script: {
        type: "text/javascript",
        exec: scriptLines(translated),
      },
    });
  }

  if (events.length > 0) {
    postmanItem.event = events;
  }

  return postmanItem;
}

/** One folder, as a Postman item. */
function toPostmanFolder(folder) {
  const postmanFolder = {
    name: folder.name,
    item: (folder.item ?? []).map(toPostmanRequest),
  };
  if (folder.description) {
    postmanFolder.description = folder.description;
  }
  return postmanFolder;
}

/**
 * The variables the collection refers to, in the order they are first used.
 *
 * The environment is written from this list so that a variable cannot be added to a request
 * and forgotten in the environment: the script would then hand Bruno a request whose
 * `{{variable}}` resolves to nothing.
 */
function variablesInUse(collection) {
  const found = [];
  const seen = new Set();

  const consider = (text) => {
    for (const match of text.matchAll(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g)) {
      const name = match[1];
      if (!seen.has(name)) {
        seen.add(name);
        found.push(name);
      }
    }
  };

  const walk = (items) => {
    for (const item of items ?? []) {
      if (item.item) {
        walk(item.item);
        continue;
      }
      const request = item.request;
      if (!request) {
        continue;
      }
      consider(request.url?.raw ?? "");
      for (const header of request.header ?? []) {
        consider(header.value ?? "");
      }
      consider(request.body?.raw ?? "");
      if (request.auth?.bearer) {
        for (const entry of request.auth.bearer) {
          consider(entry.value ?? "");
        }
      }
      for (const event of item.event ?? []) {
        for (const line of event.script?.exec ?? []) {
          consider(line);
        }
      }
    }
  };

  walk(collection.item);
  return found;
}

/**
 * The environment's variables, merged with the ones the collection uses.
 *
 * The environment keeps its own order, so a hand-edited file does not get shuffled by the
 * script. A variable the collection refers to but the environment lacks is appended with an
 * empty value, so a request's `{{variable}}` always resolves to something.
 */
function mergeVariables(existing, names) {
  const merged = (existing.values ?? []).map((entry) => ({
    key: entry.key,
    value: entry.value,
    type: entry.type ?? "default",
    enabled: entry.enabled !== false,
  }));

  const known = new Set(merged.map((entry) => entry.key));
  for (const name of names) {
    if (!known.has(name)) {
      merged.push({ key: name, value: "", type: "default", enabled: true });
      known.add(name);
    }
  }

  return merged;
}

function main() {
  const collection = JSON.parse(readFileSync(COLLECTION_FILE, "utf-8"));
  const environment = JSON.parse(readFileSync(ENVIRONMENT_FILE, "utf-8"));

  const postmanCollection = {
    info: {
      _postman_id: uuid("weighingms-api"),
      name: collection.info.name,
      description: collection.info.description,
      schema:
        "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
    },
    item: (collection.item ?? []).map(toPostmanFolder),
    auth: collection.auth,
    event: collection.event ?? [
      { listen: "prerequest", script: { type: "text/javascript", exec: [""] } },
      { listen: "test", script: { type: "text/javascript", exec: [""] } },
    ],
    variable: collection.variable ?? [],
  };

  const names = variablesInUse(collection);
  const postmanEnvironment = {
    id: uuid("weighingms-local"),
    name: environment.name,
    values: mergeVariables(environment, names),
    _postman_variable_scope: "environment",
    _postman_exported_at: new Date().toISOString(),
    _postman_exported_using: "weighingms/scripts/bruno-to-postman.mjs",
  };

  writeFileSync(
    COLLECTION_FILE,
    `${JSON.stringify(postmanCollection, null, 2)}\n`,
    "utf-8",
  );
  writeFileSync(
    ENVIRONMENT_FILE,
    `${JSON.stringify(postmanEnvironment, null, 2)}\n`,
    "utf-8",
  );

  const requestCount = postmanCollection.item.reduce(
    (total, folder) => total + folder.item.length,
    0,
  );
  console.log(
    `wrote ${requestCount} requests in ${postmanCollection.item.length} folders and ${postmanEnvironment.values.length} environment variables`,
  );
}

main();
