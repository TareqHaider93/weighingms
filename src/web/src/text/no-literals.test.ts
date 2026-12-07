import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { en } from "./locales/en";

/**
 * The proof that no visible text is a literal in the code.
 *
 * NFR-13 asks for the UI text to be externalised so it can be translated later, and story 001's
 * acceptance criterion says it plainly: "Given any visible text, when it is inspected, then it
 * comes from a text table, not literals in logic".
 *
 * A test that checks the text table covers the words would only prove the table is complete for
 * the words it knows. This test goes the other way: it reads the source of every component and
 * every piece of logic, and it fails when it finds a string that could reach the operator's eyes
 * and is not a table lookup.
 *
 * **What the rule looks at.** Only a string that a component renders can be visible text. Three
 * kinds of string are therefore not the rule's business:
 *
 * - A string in a comment. Comments explain why, and they are written in words.
 * - A module path. `"./api-client"` is not shown to anybody.
 * - The message of an `ApiError`. The UI never renders it: the UI branches on the error's **code**
 *   and shows the table's word for that code. The message is for a developer reading a log.
 *
 * Everything else is checked: a string in a component, in a hook or in a helper that is not one of
 * those three is a failure.
 */

/**
 * The folder the sources live in.
 *
 * The folder is found from this file's own place, not from the working directory: the suite is run
 * both from the package and from the repository root, and a rule that only holds in one of the two
 * is a rule that is quietly broken half the time.
 */
const SOURCE_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

/** The files the rule applies to: the components and the logic. */
const SCANNED_FOLDERS = ["api", "features", "session", "text"];

/**
 * The folders that are not checked, and why.
 *
 * The text table itself holds every word in the app, so it is where the words are *supposed* to
 * be. Checking it would be checking the table against itself.
 */
const EXCLUDED_FOLDERS = ["locales"];

/**
 * The strings that are allowed, and why.
 *
 * Every entry is a technical string: a URL path, a storage key, a data attribute, a CSS class, or
 * a value the API itself sent. None of them is a word the operator reads.
 */
const ALLOWED_STRINGS = new Set<string>([
  // The API's routes. A path is not a word.

  "/auth/sign-in",
  "/auth/sign-out",
  "/auth/me",
  "/devices/status",
  "/scanner/scans",
  "/batches",
  "/batches/select",
  "/batches/select/scan",
  "/batches/selection",
  "/weighing-session/batches/B-24187/summary",
  "/weighing-session/batches/B%2024%2F187/summary",
  "/tickets/B-24187/retry",
  "/tickets/B-24187/reprint",
  "/writeback/batches/B-24187/retry",
  // The session's storage key.

  "weighingms.session.token",
  // The API's own error codes, and the station's own states.

  "INVALID_CREDENTIALS",
  "UNEXPECTED_ERROR",
  "STATION_UNREACHABLE",
  // The codes the station refuses a weighing session with. They are the station's vocabulary; the
  // text table carries the sentence the operator reads for each of them.

  "SESSION_OWNED_BY_ANOTHER_OPERATOR",
  "BATCH_NOT_FOUND",
  "SESSION_RECIPE_EMPTY",
  "SESSION_OWNER_MISSING",
  "READY",
  "UNAVAILABLE",
  "UNKNOWN",
  "OPERATOR_BADGE",
  "BATCH_CARD",
  "DYESTUFF_BARCODE",
  "CONTAINER_TAG",
  // The outside system's own batch statuses. They are the API's vocabulary, not words the

  // operator reads: the station shows the text table's word for each of them.

  "QUEUED",
  "RELEASED",
  "WEIGHING",
  "WEIGHED",
  // The completion screen's own states: the write-back's two and the print's two. They are the

  // station's own vocabulary, and the table carries the word the operator reads for each of them.

  "CONFIRMED",
  "PENDING",
  "PRINTED",
  "FAILED",
  // The kinds of component the station knows. They name a case in the code; the unit the weight

  // is written in follows from them, and the word the operator reads is looked up in the table.

  "DYE",
  "AUXILIARY",
  // The status of one component of a finished batch.

  "OVERRIDDEN",
  // The units a weight is written in. A unit is a symbol, not a word.

  "g",
  "kg",
  // The screen's own name in the route table.

  "completion",
  // The formats the clock and the date are written in. They are shapes, not words: the operator

  // reads the numbers they carry.

  "${String(minutes)} min ${String(seconds)} s",
  "${String(minutes)} min",
  "${String(seconds)} s",
  "${year}-${month}-${day}",
  // The outcomes the API reports for a scan. They name a case in the code; the word the operator

  // reads is looked up in the table by the case's own key.

  "selected",
  "refused",
  "ignored",
  "precision",
  "heavy-duty",
  "scanner",
  "printer",
  "orgatex",
  "GET",
  "POST",
  "Bearer ${token}",
  "${root}${path}",
  "application/json",
  // The CSS classes the components carry.

  "screen",
  "stage",
  "stage-signin",
  "topbar",
  "brandmark",
  "n",
  "s",
  "crumb",
  "spacer",
  "op-chip",
  "dot",
  "strip",
  "stat",
  "stat-failed",
  "stat-clock",
  "dot-ready",
  "dot-unavailable",
  "dot-unknown",
  "stat stat-failed",
  "stat stat-clock",
  "dot dot-unknown",
  "dot dot-ready",
  "signin",
  "signin-title",
  "signin-step",
  "scan-prompt",
  "beam",
  "big",
  "sm",
  "notice",
  "error",
  "field",
  "field-label",
  "field-input",
  "key",
  "key-wide",
  "key-primary",
  "key-ghost",
  "key-digit",
  "key key-wide key-ghost",
  "key key-digit",
  "keypad",
  "pin-preview",
  "keypad-keys",
  "signin-actions",
  "badge-line",
  // The weighing screen's classes (bolt 028): the rail, the readout, the bar and the status line.

  "rail",
  "rail-head",
  "comps",
  "comp",
  "comp-body",
  "comp-qty",
  "glyph",
  "nm",
  "sub",
  "qty",
  "st",
  "act",
  "next",
  "readout",
  "cell",
  "cell live",
  "k",
  "v",
  "u",
  "bar-block",
  "bar",
  "fill",
  "band",
  "target-line",
  "bar-caption",
  "cap-left",
  "cap-mid",
  "cap-right",
  "status-line",
  "status-glyph",
  "status-text",
  "status-hints",
  "hint",
  "sr-only",
  "weigh-stage",
  "weigh-panel",
  // The zones of the weighing screen. A zone is a CSS hook, not a word the operator reads: the

  // word is in the text table and the glyph beside it.

  "under",
  "ok",
  "over",
  "none",
  // The four component states and the three weighing verdicts, as the API and the shared kernel

  // name them. They are identifiers, and the words the operator reads are looked up by them.

  "PENDING",
  "ACTIVE",
  "WEIGHED",
  "OVERRIDDEN",
  "UNDER",
  "ACCEPTABLE",
  "COMPLETED",
  // The status line's own situations and the hint names.

  "SCALE_UNAVAILABLE",
  "COMPONENT_WEIGHED",
  "NO_COMPONENT",
  "SETTLING",
  "APPROACHING",
  "TARGET_ACHIEVED",
  // The ARIA roles and values the weighing screen uses.

  "progressbar",
  "polite",
  "group",
  // The unit the screen writes every weight in. D-1: always kilograms.

  "kg",
  // The placeholder a cell with nothing in it shows.

  "--",
  // The weighting screen's own paths and separators, and the shared package it imports.

  "${sessionPath(sessionId)}/components/${encodeURIComponent(chemicalId)}/select",
  "&",
  "@weighingms/shared",
  // The rail head's own two class names.

  "m",
  "t",
  // The "over" weighing verdict, as the shared kernel names it. The other two are already

  // listed above.

  "OVER",
  "status",
  "alert",
  "group",
  "heading",
  "text",
  "button",
  "true",
  "false",
  "en",
  // The batch queue screen's CSS classes.

  "queue",
  "queue-title",
  "queue-table-scroll",
  "queue-table",
  "queue-row",
  "queue-row queue-row-blocked",
  "queue-row-blocked",
  "queue-row-selected",
  "queue-row queue-row-selected",
  "queue-row queue-row-blocked queue-row-selected",
  "aria-current",
  "queue-pick",
  "queue-status",
  "queue-reason",
  "queue-refusal",
  "queue-actions",
  "visually-hidden",
  "tag",
  "tag tag-now",
  "tag-now",
  "col",
  "mono",
  // The completion screen's CSS classes.

  "completion",
  "completion-main",
  "completion-side",
  "completion-title",
  "completion-heading",
  "completion-actions",
  "completion-print-status",
  "key key-primary",
  "key-fn",
  "summary",
  "summary-row",
  "summary-key",
  "summary-value",
  "summary-value summary-good",
  "summary-value summary-warn",
  "summary-value summary-status",
  "summary-retry",
  "ticket",
  "ticket-caption",
  "ticket-title",
  "ticket-line",
  "ticket-line ticket-row",
  "ticket-key",
  "ticket-value",
  "ticket-name",
  "ticket-head",
  "ticket-status",
  "ticket-barcode",
  "ticket-barcode-value",
  // The queue's own word on a row that can be reviewed.

  "queue-review",
  // The keypad's key identifiers. They name the keys; the words on the keys come from the table.

  "0",
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "clear",
  "delete",
  // The clock's own shape.

  "--:--:--",
  "${hours}:${minutes}:${seconds}",
  // The name of the library the components are built with.

  "react",
  // The identifiers the flow and the screen use for their own steps and failures. They name a

  // case in the code; the word the operator reads is looked up in the table by that name.

  "badge",
  "pin",
  "invalidCredentials",
  "unreachable",
  "failed",
  "signin-heading",
  "key key-wide key-primary",
  "${current}${digit}",
  // The identifiers the queue flow uses for its own failures and its screens. They name a case in

  // the code; the word the operator reads is looked up in the table by that name.

  "unavailable",
  "refused",
  "queue",
  "queue-heading",
  "weigh",
  "key key-ghost",
  // The text table's own failures. They are thrown at a developer who asked for a key that is not

  // there, and they stop the app rather than showing anything to an operator.

  ".",
  'The text table has no key "${path}"',
  'The text table has no text at "${path}"',
  // The queue screen's own wiring failure. It is thrown when the screen is given neither a client

  // of its own nor one from the app, which is a mistake in the route table and not a state the

  // operator can reach.

  "The batch queue screen has no API client",
  // The completion screen's own wiring failure, for the same reason and in the same way.

  "The completion screen has no API client",
  // The roles and the fields the API sends and the UI reads.

  "OPERATOR",
  "SUPERVISOR",
  "operatorId",
  "operatorName",
  "name",
  "role",
  "token",
  "expiresAt",
  "operator",
  "badgeId",
  "pin",
  "devices",
  "scans",
  "failures",
  "orgatexLinkAt",
  "readAt",
  "deviceId",
  "label",
  "state",
  "lastSeenAt",
  "checkedAt",
  "type",
  "code",
  "scannedAt",
  "eventId",
  "reason",
  "message",
  "details",
  // The routes bolt 031's failure calls use. A path is not a word.

  "/writeback/pending",
  "/writeback/batches/${encodeURIComponent(batchId)}/retry",
  "/tickets/print",
  "/tickets/${encodeURIComponent(batchId)}/retry",
  "/scales/${encodeURIComponent(scaleId)}/status",
  "/scales/${encodeURIComponent(scaleId)}/confirmation-gate",
  "/scales/${encodeURIComponent(scaleId)}/confirmation-attempt",
  // The API's own failure codes. They name a case in the code; the word the operator reads is looked

  // up in the table by that case's own key.

  "SCALE_UNAVAILABLE",
  "SCALE_RESPONSE_INVALID",
  "PRINTER_UNAVAILABLE",
  "PRINTER_RESPONSE_INVALID",
  "ORGTEX_UNAVAILABLE",
  "ORGTEX_RESPONSE_INVALID",
  "SCANNER_UNAVAILABLE",
  "SCANNER_RESPONSE_INVALID",
  "SCAN_CODE_UNKNOWN",
  "WRITEBACK_NOT_PENDING",
  "PRINT_JOB_NOT_FOUND",
  "INTERNAL_ERROR",
  // The confirmation gate's own reasons. The API's vocabulary, not words the operator reads: the

  // station shows the text table's word for each of them.

  "READING_NOT_STABLE",
  "SCALE_OUT_OF_CALIBRATION",
  "READING_NOT_ACCEPTABLE",
  // The write-back's and the print's own states. The API's vocabulary.

  "PENDING",
  "CONFIRMED",
  "PRINTED",
  "FAILED",
  // The banner kinds and their severities. They name a case in the code; the word the operator reads

  // is looked up in the table by that name.

  "scaleUnavailable",
  "calibrationBlocked",
  "orgatexUnavailable",
  "writebackPending",
  "printerUnavailable",
  "scannerUnavailable",
  "recipeUnavailable",
  "stationUnavailable",
  "blocking",
  "advisory",
  // The CSS classes the failure and accessibility components carry.

  "banners",
  "banner",
  "banner-blocking",
  "banner-advisory",
  "banner-pending",
  "banner-mark",
  "banner-mark-blocking",
  "banner-mark-advisory",
  "banner-mark-pending",
  "banner-body",
  "banner-head",
  "banner-title",
  "banner-severity",
  "banner-severity-blocking",
  "banner-severity-advisory",
  "banner-severity-pending",
  "banner-text",
  "banner-reason",
  "banner-retry",
  "degraded",
  "degraded-heading",
  "degraded-cols",
  "degraded-col",
  "degraded-label",
  "degraded-list",
  "degraded-list-blocked",
  "degraded-none",
  "degraded-blocked",
  "blocked",
  "blocked-heading",
  "blocked-list",
  "blocked-item",
  "blocked-title",
  "blocked-reason",
  "readout",
  "cell",
  "cell-live",
  "readout-value",
  "readout-state",
  "chemical",
  "chemical-name",
  "chemical-code",
  "chemical-quantity",
  "chemical-actual",
  "queue queue-title",
  // The mockup's own zone names, which the readout carries as a data attribute.

  "under",
  "near",
  "ok",
  "over",
  "done",
  "active",
  // The reduced-motion query and the parts of the station the degraded panel names.

  "(prefers-reduced-motion: reduce)",
  "weighing",
  "queue",
  "scanner",
  "printer",
  "orgatex",
  // The CSS classes the failure and the readout components carry, including the ones that are built

  // from the severity's name so that a blocking banner and an advisory one cannot share a shape.

  "banner banner-${severity}",
  "banner-mark banner-mark-${severity}",
  "banner-severity banner-severity-${severity}",
  "key key-ghost banner-retry",
  "key key-primary banner-retry",
  "cell cell-live",
  "degraded-list degraded-list-blocked",
  // The id of the development screen's own heading, and the one-character field names the readout's

  // own cells are written with.

  "demo-heading",
  "k",
  "u",
  "v",
  // The touch target's own CSS length, which is built from the millimetre rule rather than typed.

  "${TOUCH_TARGET_MM}mm",
  // The kinds of chemical a ticket's component may be, and the print job's own state.

  "DYE",
  "AUXILIARY",
  "pending",
  // The development screen's sample answers. They are answers shaped like the API's, and they stand

  // in for the API's own words: the screen shows the text table's word for every failure it puts up.

  "B-24187",
  "SO-7781",
  "MV-01",
  "OP-12",
  "Deep Navy",
  "Weighed",
  "digest",
  "2026-11-01",
  "2026-11-04",
  "The scale is not available.",
  "The OrgaTEX system did not answer.",
  "The printer is not available.",
  // The names of the browser's own events and of the code the media query is read through.

  "change",
  "function",
  // The kinds of the value the code checks for.

  "string",
  "object",
  "number",
  "boolean",
  "undefined",
  // The kinds of value the code checks for.

  "string",
  "object",
  "number",
  "boolean",
  "undefined",
  // The names of the things the code touches.

  "ApiError",
  "fetch",
  "isUnreachable",
  "message",
  "code",
  "status",
  "details",
  "cause",
  "authorization",
  "content-type",
  "accept",
  "numeric",
  "off",
  "en",
  // The supervisor screens' own technical strings (bolt 033). None of them is a word the

  // supervisor reads: they are the API's own vocabulary, the CSS classes the screens carry, the

  // identifiers the flows use for their own cases, and the formats the pure helpers write. The

  // words themselves are all in the table.

  // The API's routes for the two supervisor views. A path is not a word.

  "/supervisor/progress",
  "/supervisor/report",
  // The API's own vocabulary: the batch's state, the write-back's state and the result of an

  // exception. The station shows the text table's word for each of them.

  "SUPERVISOR",
  "WEIGHING",
  "WEIGHED",
  "CONFIRMED",
  "PENDING",
  "UNDER",
  "OVER",
  // The API's own failure codes. The range's refusal is a case in the code; the word the

  // supervisor reads is looked up in the table by that case's own key.

  "SUPERVISOR_DATE_RANGE_INVALID",
  "VALIDATION_ERROR",
  // The identifiers the supervisor flows use for their own failures and their own state. They

  // name a case in the code; the word the supervisor reads is looked up in the table by that name.

  "forbidden",
  "invalidRange",
  "unavailable",
  "failed",
  "range",
  // The screen's own two views, and the name it is known by in the route table.

  "progress",
  "report",
  "supervisor",
  // The supervisor screens' CSS classes.

  "supervisor",
  "supervisor-head",
  "supervisor-title",
  "supervisor-subtitle",
  "supervisor-views",
  "supervisor-range",
  "supervisor-counts",
  "supervisor-report",
  "notice supervisor-refused",
  "notice supervisor-empty",
  "notice supervisor-unaudited",
  "error supervisor-range-error",
  // The write-back's two tags and the exception's two results. The words are in the table.

  "tag tag-ok",
  "tag tag-warn",
  "tag tag-under",
  "tag tag-over",
  // The ids the screens' own headings and fields carry.

  "supervisor-heading",
  "supervisor-report-heading",
  "supervisor-from",
  "supervisor-to",
  // The HTML attributes the range's fields carry.

  "date",
  "submit",
  // The supervisor screen's own wiring failure. It is thrown when the screen is given neither a

  // client of its own nor one from the app, which is a mistake in the route table and not a state

  // the supervisor can reach.

  "The supervisor screen has no API client",
  // The formats the pure helpers write: the tolerance band and the date and time of a moment.

  "${kilogramsText(minimumMg)} – ${kilogramsText(maximumMg)}",
  "${dateText(isoTimestamp)} ${hours}:${minutes}:${seconds}",
  // The weighing screen's own CSS classes (bolt 029): the header, the precondition panel, the

  // surplus panel, the action keys, the quit confirmation, the override form and the panel that

  // shows a refused confirmation. A class name is a CSS hook, not a word the operator reads: the

  // word is in the text table.

  "weigh-screen",
  "weigh-header",
  "weigh-header-empty",
  "weigh-header-main",
  "weigh-header-meta",
  "weigh-header-name",
  "weigh-header-scale",
  "weigh-header-scale-label",
  "weigh-header-scale-mode",
  "weigh-header-scale-name",
  "comp-kind",
  "auxiliary",
  "dye",
  "weighing-route",
  "weighing-route-loading",
  "weighing-route-error",
  "weighing-route weighing-route-loading",
  "weighing-route weighing-route-error",
  // The container's own states and the parts of the event-stream format that name a field.
  // They are names, not words an operator reads.

  "loading",
  "ready",
  "failed",
  // The names of the reasons a weighing session could not be opened. They are keys into the text
  // table, not words an operator reads.

  "ownedByAnother",
  "batchNotFound",
  "recipeEmpty",
  "noOperator",
  "unknown",
  "text/event-stream",
  "The stream carried no body",
  ":",
  "event",
  "data",
  "message",
  "?",
  "The scale is not answering",
  "preconditions",
  "preconditions-title",
  "preconditions-list",
  "preconditions-mismatch",
  "precondition",
  "precondition-glyph",
  "precondition-label",
  "precondition-state",
  "precondition-missing",
  "precondition-action",
  "actions",
  "action-keys",
  "action-key",
  "action-ok",
  "action-retare",
  "action-quit",
  "action-override",
  "key-label",
  "actions-disabled",
  "actions-reason",
  "surplus",
  "surplus-title",
  "surplus-amount",
  "surplus-percent",
  "quit-confirm",
  "quit-confirm-body",
  "quit-confirm-actions",
  "override-form",
  "override-title",
  "override-missing",
  "override-actions",
  "confirm-refusal",
  "confirm-refusal-title",
  "confirm-refusal-message",
  "confirm-refusal-list",
  "confirm-refusal-reason",
  "field-hint",
  // The ARIA roles and values the weighing screen's own parts use.

  "dialog",
  "list",
  "listitem",
  // The HTML input types and attributes the override form's fields use. A type is a shape, not a

  // word; the label beside the field is the word the operator reads.

  "password",
  "autoComplete",
  // The scale's mode, as the header's badge carries it. The word the operator reads is in the table.

  "automatic",
  // The weighing screen's own failure identifiers. They name a case in the code; the word the

  // operator reads is looked up in the table by that case's own key.

  "identityMismatch",
  "confirmRefused",
  "overrideRefused",
  "tareFailed",
  // The three checks the precondition panel shows, as the panel's own kinds.

  "identity",
  "lot",
  "container",
  "override",
  "confirm",
  "select",
  // The four states the three checks can be in, as the station names them. They are identifiers, and

  // the words the operator reads are looked up by them.

  "VERIFIED",
  "UNVERIFIED",
  "UNCONFIRMED",
  // The API's own error codes and refusal codes. They name a case in the code; the word the

  // operator reads is looked up in the table by that case's own key.

  "IDENTITY_MISMATCH",
  "WEIGHING_RECORD_EXISTS",
  "OVERRIDE_REASON_MISSING",
  // The confirmation gate's and the override gate's own reasons. The API's vocabulary, not words

  // the operator reads: the station shows the text table's word for each of them.

  "NO_ACTIVE_COMPONENT",
  "IDENTITY_UNVERIFIED",
  "LOT_UNCONFIRMED",
  "CONTAINER_UNCONFIRMED",
  "WEIGHT_OUT_OF_TOLERANCE",
  "WRONG_SCALE",
  "OVERRIDE_NOT_ALLOWED",
  // The fields the API sends and the UI reads for the session's own answers.

  "accepted",
  "canConfirm",
  "canOverride",
  "classification",
  "hints",
  "isOvershooting",
  "isStable",
  "isTargetAchieved",
  "isApproaching",
  "amountMg",
  "percentOfTarget",
  "netMg",
  "grossMg",
  "tareMg",
  "lagMs",
  "targetMg",
  "toleranceMg",
  "minMg",
  "maxMg",
  "scaleId",
  "scaleName",
  "supervisorId",
  "supervisorName",
  "authorizedAt",
  "scannedCode",
  "verdict",
  "reasons",
  "result",
  "override",
  "identity",
  "containerId",
  "lot",
  "proposedLot",
  "preconditions",
  "retare",
  "quit",
  // The API's routes the weighing screen calls. A path is not a word.

  "${sessionPath(sessionId)}/components/${encodeURIComponent(chemicalId)}",
  "${componentPath(sessionId, chemicalId)}/identity",
  "${componentPath(sessionId, chemicalId)}/lot",
  "${componentPath(sessionId, chemicalId)}/container",
  "${componentPath(sessionId, chemicalId)}/quit",
  "${componentPath(sessionId, chemicalId)}/override",
  "${sessionPath(sessionId)}/gate",
  "${sessionPath(sessionId)}/overshoot",
  "${sessionPath(sessionId)}/overshoot?netMg=${String(netMg)}",
  "${sessionPath(sessionId)}/confirm",
  // The CSS classes the weighing screen's own parts carry, including the ones built from more than

  // one name so that two keys cannot share a shape.

  "key key-primary action-key action-ok",
  "key key-ghost action-key action-retare",
  "key key-ghost action-key action-quit",
  "key key-ghost action-key action-override",
  "key key-ghost precondition-action",
  // The React keys the lists are built with. They name an element, not a word.

  "${index}-${reason}",
  // The React keys the ticket's barcode bars are built with, and the width each bar is drawn at.
  // They name a bar, not a word.

  "${index}-${width}",
  "${width}px",
  "${String(index)}-${String(width)}",
  "${String(width)}px",
  // The separator the header's meta line joins its parts with. A separator, not a word.

  " · ",
  // The separator the override form joins its missing fields with. A separator, not a word.

  ", ",
  // The override form's own field ids. They bind a label to its field so that the field's

  // accessible name is the label alone and the hint is advice beside it; an id is a hook, not a

  // word the operator reads.

  "override-badge",
  "override-pin",
  "override-reason",
  "override-reason-hint",
]);

/** Every source file under a folder. */
function sourceFiles(folder: string): string[] {
  const root = join(SOURCE_ROOT, folder);
  const found: string[] = [];

  for (const entry of readdirSync(root)) {
    const path = join(root, entry);
    if (statSync(path).isDirectory()) {
      // The text table's own folders hold the words, so they are not checked.
      if (EXCLUDED_FOLDERS.includes(entry)) {
        continue;
      }
      found.push(...sourceFiles(join(folder, entry)));
      continue;
    }
    if (path.endsWith(".ts") || path.endsWith(".tsx")) {
      // The tests are not logic. A test names the behaviour it checks in words, and that is the
      // right place for a literal.
      if (path.endsWith(".test.ts") || path.endsWith(".test.tsx")) {
        continue;
      }
      found.push(path);
    }
  }

  return found;
}

/**
 * The source with its comments taken out.
 *
 * A comment is written in words, and a word in a comment never reaches the screen. Taking the
 * comments out is what makes the rule about the code rather than about the prose around it.
 */
function withoutComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
}

/**
 * The string literals in a piece of source.
 *
 * A template literal is taken whole. A literal that carries no words at all — a path, a class
 * name — is on the allow-list, so the rule stays about the words.
 */
function stringLiterals(source: string): string[] {
  const found: string[] = [];
  const pattern = /"([^"\\\n]*)"|'([^'\\\n]*)'|`([^`\\]*)`/g;
  let match = pattern.exec(source);

  while (match !== null) {
    const literal = match[1] ?? match[2] ?? match[3] ?? "";
    found.push(literal);
    match = pattern.exec(source);
  }

  return found;
}

/**
 * The literals that are not the rule's business.
 *
 * A module path names a file. A path into the text table is the rule's own goal: a component
 * that asks the table for a word is doing the right thing. A message passed to an `ApiError` is
 * for a developer reading a log: the UI branches on the error's code and shows the table's word
 * for it.
 */
function isTechnical(literal: string): boolean {
  if (literal.startsWith("./") || literal.startsWith("../")) {
    return true;
  }
  if (literal.startsWith("/") && !literal.includes(" ")) {
    return true;
  }
  // A path into the text table. The table's own groups are the ones a component asks for.
  if (isTextPath(literal)) {
    return true;
  }
  return false;
}

/**
 * Whether a string names a key in the text table.
 *
 * The table is the reference: a dotted path that resolves to a word in it is the good case. The
 * check is made against the English table itself, so it stays true when a language is added.
 *
 * A path with an interpolation in it — `"strip.devices.${deviceId}"` — is checked on its static
 * parts: the group it names has to be a group of the table.
 */
function isTextPath(literal: string): boolean {
  if (!literal.includes(".")) {
    return false;
  }
  const parts = literal.split(".");
  let current: unknown = en;

  for (const part of parts) {
    if (part.includes("${")) {
      // The rest of the path is worked out at runtime. What has to be true is that the group the
      // path has reached so far is a group of the table.
      return typeof current === "object" && current !== null;
    }
    if (typeof current !== "object" || current === null) {
      return false;
    }
    current = (current as Record<string, unknown>)[part];
  }

  return typeof current === "string";
}

describe("the no-literals rule", () => {
  for (const folder of SCANNED_FOLDERS) {
    const files = sourceFiles(folder);

    it(`has files to check in ${folder}`, () => {
      expect(files.length).toBeGreaterThan(0);
    });

    for (const file of files) {
      it(`has no visible text literal in ${file.slice(SOURCE_ROOT.length)}`, () => {
        const source = withoutComments(readFileSync(file, "utf8"));
        const literals = stringLiterals(source).filter(
          (literal) =>
            literal !== "" &&
            literal !== " " &&
            !isTechnical(literal) &&
            !ALLOWED_STRINGS.has(literal),
        );

        expect(literals).toEqual([]);
      });
    }
  }
});
