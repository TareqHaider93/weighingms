/**
 * The English text table: every string the operator can see.
 *
 * The table is the app's only source of visible text (NFR-13). Components do not carry literals;
 * they ask the table for a word. A later bolt adds a language by adding one more file beside this
 * one and one entry in `locales/index.ts` — no component changes.
 *
 * The table is shaped like the screen rather than like a flat bag of keys, because the same words
 * recur in the same shapes: the strip's five device labels, the sign-in screen's steps, the error
 * messages. Nesting keeps the names readable and keeps two different screens from fighting over one
 * flat key.
 *
 * Even the characters that are not words are here: the digits of the keypad, the dot that separates
 * a device from its state, the bullet that masks a PIN digit. A bullet is a character like any
 * other, and a language may want to write it differently.
 */

import { deepFreeze } from "../text-table";

/** The English table. Frozen, so a component cannot change a word for the next one to read. */
export const en = deepFreeze({
  /** Words that stand alone: the brand, the frame's field names. */
  common: {
    brand: "WeighingMS",
    station: "Station",
    batch: "Batch",
    order: "Order",
    machine: "Machine",
    shade: "Shade",
    operator: "Operator",
    language: "Language",
    clock: "Clock",
    /** Shown where a value is not known yet, in place of an empty cell. */
    none: "--",
    /** The dot that separates a thing on the strip from its state. */
    separator: "·",
    /** The station's own name, as the header shows it. */
    stationName: "Station 01",
  },

  /** The header (mockup element E1). */
  header: {
    /**
     * The station's own name.
     *
     * It is only a placeholder because the station's name is a fact about the station rather than
     * a word; the header renders the name in capitals, the way the mockup does.
     */
    stationLabel: "{station}",
    /** The batch context, shown only when a batch is open. */
    batchLabel: "Batch",
    orderLabel: "Order",
    machineLabel: "Machine",
    shadeLabel: "Shade",
    /** The operator chip. */
    operatorLabel: "Operator {operator}",
    /** Shown when nobody is signed in. */
    signedOut: "Not signed in",
  },

  /** The status strip (mockup element E15). */
  strip: {
    /** The label of each of the five things the strip carries. */
    devices: {
      precision: "Scale 3 kg",
      "heavy-duty": "Scale 32 kg",
      scanner: "Scanner",
      printer: "Printer",
      orgatex: "OrgaTEX",
    },
    /** The three states a thing on the strip can be in. */
    states: {
      READY: "Ready",
      UNAVAILABLE: "Unavailable",
      UNKNOWN: "Unknown",
    },
    /** Beside the OrgaTEX indicator, when the link is up. */
    linked: "Linked {time}",
    /** Beside the OrgaTEX indicator, when the station has never heard from it. */
    notLinked: "Not linked",
    /** The accessible description of the strip as a whole. */
    label: "Device status",
    /** The accessible description of one indicator. */
    deviceLabel: "{device}: {state}",
    /** What is shown when the clock cannot be read. */
    clockUnknown: "--:--:--",
  },

  /** The sign-in screen. */
  signIn: {
    /**
     * The heading of the sign-in screen.
     *
     * It says "operator" because the screen also has a button that says "Sign in", and two
     * different things on one screen should not carry the same words.
     */
    title: "Operator sign-in",
    /** The badge step. */
    badgePrompt: "Scan your badge to sign in",
    badgeHint:
      "Scan your badge with the reader, or type the badge number below.",
    /** The manual badge entry, offered when the scanner is not working. */
    badgeLabel: "Badge number",
    badgePlaceholder: "Badge number",
    /** The PIN step. */
    pinPrompt: "Enter your PIN",
    pinHint: "Type your four-digit PIN and press Sign in.",
    pinLabel: "PIN",
    /** The submit key. */
    submit: "Sign in",
    /** The key that removes the last digit. */
    clear: "Clear",
    /** The key that removes the last digit, for the screen reader. */
    backspace: "Delete last digit",
    /** The masked preview of the digits entered so far. */
    pinPreviewLabel: "PIN entered so far",
    /** What is shown while the sign-in request is in flight. */
    working: "Signing in...",
    /** The key that goes back to the badge step. */
    useAnotherBadge: "Use another badge",
    /** The notice shown when the scanner is not working. */
    scannerUnavailable:
      "The badge reader is not working. Type your badge number instead.",
    /** The heading of the keypad. */
    keypadLabel: "PIN keypad",
  },

  /** The keypad's own characters. */
  keypad: {
    /** The character that masks one entered digit. */
    mask: "•",
    /** The character on the backspace key. */
    backspaceGlyph: "⌫",
    /** The ten digits, in the order they are shown. */
    digits: {
      "0": "0",
      "1": "1",
      "2": "2",
      "3": "3",
      "4": "4",
      "5": "5",
      "6": "6",
      "7": "7",
      "8": "8",
      "9": "9",
    },
  },

  /** The batch queue screen. */
  queue: {
    /** The heading of the queue screen. */
    title: "Batch queue",
    /** The scan prompt's first line: what the operator is being asked to do. */
    scanPrompt: "Scan a batch card to begin",
    /** The scan prompt's second line: the other way of choosing a batch. */
    scanHint: "Or touch a row below.",
    /** The table's caption, for a screen reader. */
    tableCaption: "Batches the station may work on",
    /** The seven column names. */
    columns: {
      batch: "Batch",
      order: "Order",
      machine: "Machine",
      fabric: "Fabric / lot",
      shade: "Shade",
      components: "Comp.",
      status: "Status",
    },
    /**
     * The word for each status the station knows.
     *
     * The outside system's own spelling is not shown: it cannot be translated. A status the station
     * does not know is shown as the outside system spelled it.
     */
    status: {
      QUEUED: "Queued",
      RELEASED: "Released",
      WEIGHING: "Weighing",
      WEIGHED: "Weighed",
    },
    /** Shown when the outside system knows no batches at all. */
    empty: "There is no work waiting.",
    /** The key that reads the queue again. */
    refresh: "Refresh queue",
    /**
     * The word on a row that has already been weighed.
     *
     * The row is still live: it opens the batch's stored summary for a review, which weighs
     * nothing.
     */
    review: "Tap to review",
    /** What is shown while a choice is in flight. */
    working: "Loading...",
  },

  /** The completion screen, and the review of a completed batch. */
  completion: {
    /** The heading of the completion screen. */
    title: "Batch weighed",
    /** The heading when a finished batch is opened for a review. */
    reviewTitle: "Batch review",
    /**
     * The notice that says the view is read-only.
     *
     * It is shown in the review, so a screen reader says it and not only a sighted operator can
     * tell that nothing can be weighed from this screen.
     */
    reviewNotice:
      "This batch has been weighed. This view is read-only and nothing can be weighed from it.",
    /** What is shown while the summary is being read. */
    loading: "Reading the summary...",
    /** The summary's rows. */
    components: "Components weighed",
    withinTolerance: "All within tolerance",
    total: "Total dispensed",
    elapsed: "Elapsed",
    operator: "Operator",
    writeback: "Written to OrgaTEX",
    print: "Ticket printed",
    /** How many components were weighed, out of the batch's own total. */
    componentsCount: "{count} of {total}",
    /** The total's unit. */
    kilograms: "kg",
    /** The two answers to "all within tolerance". */
    yes: "YES",
    no: "NO",
    /** The key that retries a pending write-back. */
    retryWriteback: "Retry",
    /** The keys on the screen. */
    printTicket: "Print ticket",
    reprint: "Reprint",
    nextBatch: "Next batch",
    /** The function keys the mockup puts on the two main keys. */
    fnF1: "F1",
    fnF3: "F3",
    /** What is shown when the ticket was printed. */
    printedStatus: "PRINTED {time}",
    /** What is shown when the ticket was not printed. */
    printFailedStatus: "NOT PRINTED",
    /**
     * The ticket preview's own words.
     *
     * They are the ticket's field names, as the label carries them. The ticket is a printed thing,
     * so its words are the printed ones.
     */
    ticketTitle: "Ticket preview",
    ticketHeading: "FCI DYEING — WEIGHING TICKET",
    ticketBatch: "BATCH",
    ticketOrder: "ORDER",
    ticketMachine: "MACHINE",
    ticketShade: "SHADE",
    ticketDate: "DATE",
    ticketOperator: "OPER.",
    ticketComponents: "COMPONENT",
    ticketTarget: "TGT",
    ticketActual: "ACT",
    /** What is shown on the ticket before the printer has answered. */
    ticketPending: "TICKET NOT PRINTED YET",
    /**
     * The states the write-back and the print can be in.
     *
     * The API's own spelling is not shown: it cannot be translated. A state the table does not know
     * is shown as the API spelled it.
     */
    status: {
      writeback: {
        CONFIRMED: "CONFIRMED",
        PENDING: "PENDING",
      },
      print: {
        PRINTED: "PRINTED",
        FAILED: "NOT PRINTED",
      },
    },
  },

  /** The messages the operator sees when something goes wrong. */
  errors: {
    /** A wrong badge or a wrong PIN. */
    invalidCredentials: "That badge or PIN is not right. Try again.",
    /** The station could not be reached. */
    unreachable: "The station cannot be reached. Try again in a moment.",
    /** The sign-in request itself failed for some other reason. */
    signInFailed: "The sign-in could not be completed. Try again.",
    /** The status strip could not be read. */
    statusUnavailable: "Device status is not available.",
    /** The batch queue could not be read. */
    queueUnavailable:
      "The batch queue is not available. Try again in a moment.",
    /** A batch could not be selected. */
    selectionFailed: "That batch could not be selected.",
    /** The completion summary could not be read. */
    summaryUnavailable: "The summary is not available. Try again in a moment.",
    /** The completion summary could not be read, for some other reason. */
    summaryFailed: "The summary could not be read.",
    /**
     * The message a failed call carries.
     *
     * The operator never reads this: the screen shows the operator's message above. It is here so
     * that a developer reading a log sees a word from the same table as everything else.
     */
    stationUnreachable: "The station could not be reached",
    /** The message a failed call carries when the station's answer could not be used. */
    unexpected: "The station answered {status}",
  },
});

/** The English table's type. A later language's table is checked against it. */
export type TextTable = typeof en;
