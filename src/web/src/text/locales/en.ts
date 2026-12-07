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

  strip: {
    /** The label of each of the five things the strip carries. */
    devices: {
      precision: "Precision Scale",
      "heavy-duty": "Heavy-Duty Scale",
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

  rail: {
    /** The rail's heading: the recipe's own name. */
    title: "Recipe",
    /** The heading's count line, e.g. "2 of 5 components weighed". */
    progress: "{done} of {total} components weighed",
    /** The label of the accessible description of the whole rail. */
    label: "Recipe components",
    /** The accessible description of one row. */
    rowLabel: "{name}, {code}, target {target}, {scale}, {state}",
    /** The words of the four component states. */
    states: {
      PENDING: "Pending",
      ACTIVE: "Weighing",
      WEIGHED: "Weighed",
      OVERRIDDEN: "Overridden",
    },
    /** The words the state markers carry, so the state is a word as well as a shape. */
    markers: {
      PENDING: "PENDING",
      ACTIVE: "WEIGHING",
      WEIGHED: "WEIGHED",
      OVERRIDDEN: "OVERRIDDEN",
    },
    /**
     * The glyphs that tell the four states apart without colour.
     *
     * A hollow disc for pending, a right-pointing triangle for the active one, a tick for a
     * finished one and a not-equal sign for an overridden one: four shapes that stay apart in
     * greyscale and on a monochrome terminal.
     */
    glyphs: {
      PENDING: "○",
      ACTIVE: "▸",
      WEIGHED: "✓",
      OVERRIDDEN: "≠",
    },
    /** The mark that shows the component the station suggests next. */
    suggested: "Next",
    /**
     * The label of the scale a component is weighed on.
     *
     * **The scale's own name, and nothing else.** The mockup's rail reads "DYE-1180 · Precision
     * Scale" — the name says which scale it is, and a "Scale:" in front of it says it twice. The
     * name is also what the row's accessible description carries, so the fact is not lost when the
     * visible line is short.
     */
    scaleLabel: "{scale}",
    /** The label of the row's actual weight. */
    actualLabel: "Actual",
  },

  readout: {
    /** The cell that shows what is on the scale now. */
    now: "Weighed now",
    /** The cell that shows how much is still to weigh. */
    remaining: "Still to weigh",
    /** The cell that shows the target. */
    target: "Target",
    /** The accessible description of the readout as a whole. */
    label: "Live weight readout",
    /** The three cells' names, as the mockup labels them. */
    live: "Weighed now",
    /** What is shown when there is no reading at all. */
    none: "--",
    /**
     * The description of the live value, for a screen reader.
     *
     * The digits are read out by the screen reader anyway; what it cannot say is whether the reading
     * is live, and that is the fact an operator with a screen reader needs most.
     */
    liveLabel: "Live weight",
    /** The description of a readout that is not live because the scale is gone. */
    notLiveLabel: "Last reading, not live",
  },

  bar: {
    /** The accessible description of the bar. */
    label: "Weighing progress",
    /**
     * The caption's tolerance text, e.g. "Tolerance ±0.0005 kg".
     *
     * The sign is written here rather than composed from two words, because a language may want
     * to put the sign somewhere else in the sentence.
     */
    tolerance: "Tolerance ±{tolerance}",
    /** The caption's range text, e.g. "0.0935 – 0.0945 kg". */
    range: "{min} – {max}",
    /** The caption's full-scale text, e.g. "Full scale 3.0000 kg". */
    fullScale: "Full scale {fullScale}",
    /** The bar's fill, for the screen reader. */
    fillLabel: "Weighed {percent}% of the scale's range",
  },

  status: {
    /** The accessible description of the status line. */
    label: "Weighing status",
    /** The situations that are not the three-state message. */
    situations: {
      SCALE_UNAVAILABLE:
        "The scale is not answering. The weight on the screen is not a live reading.",
      COMPONENT_WEIGHED:
        "The component is weighed and confirmed. Choose the next one from the recipe.",
      NO_COMPONENT: "Choose a component from the recipe to start weighing.",
      SETTLING: "The weight is still settling.",
    },
    /** The three three-state messages. */
    messages: {
      UNDER: "More chemical is required. {remaining} still to weigh.",
      ACCEPTABLE: "The requirement is satisfied. Press OK to confirm.",
      OVER: "The quantity is excessive. The surplus is {surplus}.",
    },
    /** The advisory hints. */
    hints: {
      APPROACHING: "Approaching",
      TARGET_ACHIEVED: "Target achieved",
      SETTLING: "Settling",
    },
    /** The glyphs that tell the three states apart without colour. */
    glyphs: {
      UNDER: "▼",
      ACCEPTABLE: "●",
      OVER: "▲",
    },
  },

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
    /** What is shown while a choice is in flight. */
    working: "Loading...",
    /**
     * The word on a row that has already been weighed.
     *
     * The row is still live: it opens the batch's stored summary for a review, which weighs
     * nothing.
     */
    review: "Tap to review",
  },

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
     * The status line of the ticket.
     *
     * **It is the label's own line, so it is in the table like every other word on the ticket.**
     * The line says how the batch was accepted, and it must never lie: "ALL WITHIN TOLERANCE" is
     * true only when every component was within tolerance. A batch accepted on a supervisor's
     * judgement names the override instead.
     */
    statusLine: {
      /** The line of a batch whose components were all weighed within their tolerance. */
      allWithinTolerance: "ALL WITHIN TOLERANCE",
      /** The line of a batch that was accepted on a supervisor's judgement. */
      override: "OVERRIDE",
      /** The line of a batch that was accepted on a supervisor's judgement, with the reason. */
      overrideWithReason: "OVERRIDE: {reason}",
      /** The marker a reprint carries, so a replacement is never mistaken for the original. */
      reprint: "REPRINT - {line}",
    },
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

  chemical: {
    /** The name of the quantity column, for a screen reader. */
    quantityLabel: "Target quantity",
    /** The name of the quantity cell, when the component has been weighed. */
    actualLabel: "Weighed quantity",
  },

  supervisor: {
    /** The heading of the supervisor screen. */
    title: "Supervisor",
    /** The heading of the progress view. */
    progressTitle: "Batch progress",
    /** The heading of the period report. */
    reportTitle: "Exception report",
    /** The key that shows the progress view. */
    viewProgress: "Progress",
    /** The key that shows the period report. */
    viewReport: "Report",
    /** What is shown while a read is in flight. */
    loading: "Reading...",
    /** Shown when no batch is being weighed and none has been weighed. */
    emptyProgress: "No batches are in progress.",
    /**
     * Shown when the period held no exceptions.
     *
     * It says the **period** held nothing, so that it cannot be read as a refusal: a refused
     * range is a failure and is shown as one.
     */
    emptyReport: "There are no exceptions in this period.",
    /** The key that reads the view again. */
    refresh: "Refresh",
    /** The label of the range's first day. */
    fromLabel: "From",
    /** The label of the range's last day. */
    toLabel: "To",
    /** The key that asks for the report of the range. */
    showReport: "Show report",
    /** The "n of N" of a batch. */
    progressCount: "{weighed} of {total}",
    /** The count of the tolerance failures in the period. */
    failures: "Tolerance failures",
    /** The count of the overrides in the period. */
    overrides: "Overrides",
    /**
     * The notice about an override that left no audit event.
     *
     * It is a count and not a word, because the number is the fact.
     */
    unaudited: "{count} override(s) with no audit event",
    /**
     * The notice shown to an operator who is not offered the screens.
     *
     * It is a **notice** and not an error: nothing went wrong. The screens are for supervisors and
     * this session is not one.
     */
    notPermitted: "These screens are for supervisors.",
    /** The progress table's caption, for a screen reader. */
    progressTableCaption: "Batches being weighed and batches weighed",
    /** The report table's caption, for a screen reader. */
    reportTableCaption: "Exceptions of the period",
    /** The columns of the two tables. */
    columns: {
      batch: "Batch",
      order: "Order",
      machine: "Machine",
      shade: "Shade",
      progress: "Progress",
      writeback: "Write-back",
      when: "When",
      chemical: "Chemical",
      operator: "Operator",
      result: "Result",
      /** The weight that was read. The unit is in the column's own name. */
      actualKg: "Actual (kg)",
      /** The band the weight had to fall in. The unit is in the column's own name. */
      toleranceKg: "Tolerance (kg)",
      supervisor: "Supervisor",
      reason: "Reason",
    },
    /** The write-back's own state. */
    writebackState: {
      CONFIRMED: "CONFIRMED",
      PENDING: "PENDING",
    },
    /** The batch's own state. */
    batchStatus: {
      WEIGHING: "Weighing",
      WEIGHED: "Weighed",
    },
    /** Where the weight fell. */
    result: {
      UNDER: "UNDER",
      OVER: "OVER",
    },
    /** The failures the screen can show. */
    errors: {
      /** The progress could not be read because the station could not be reached. */
      progressUnavailable:
        "The batch progress is not available. Try again in a moment.",
      /** The progress could not be read for some other reason. */
      progressFailed: "The batch progress could not be read.",
      /** The report could not be read because the station could not be reached. */
      reportUnavailable:
        "The exception report is not available. Try again in a moment.",
      /** The report could not be read for some other reason. */
      reportFailed: "The exception report could not be read.",
      /**
       * The range was refused.
       *
       * It is a **different** failure from every other one, and it says so: the request was
       * understood and turned down. The station's own reason is shown beside it.
       */
      rangeInvalid:
        "The date range cannot be answered. Both dates must be calendar days, and the range must not end before it starts.",
      /** The session was refused for its role. The person is still signed in. */
      forbidden: "These screens are for supervisors.",
    },
  },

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
    /** The weighing session could not be opened. */
    weighingFailed: "The weighing session could not be opened.",

    /**
     * The banner titles.
     *
     * Each one names the failure in the fewest words that still say what it is. A banner an operator
     * has to read twice is a banner that was worded badly.
     */
    banner: {
      scaleUnavailable: "Scale unavailable",
      calibrationBlocked: "Calibration overdue",
      orgatexUnavailable: "OrgaTEX unavailable",
      writebackPending: "OrgaTEX write-back pending",
      printerUnavailable: "Printer unavailable",
      scannerUnavailable: "Scanner unavailable",
      recipeUnavailable: "Recipe could not be loaded",
      stationUnavailable: "The station cannot be reached",
    },

    /**
     * The banner bodies.
     *
     * Each says **what happened and what the operator can still do**, because a banner that only says
     * what went wrong leaves the operator guessing what to do next.
     */
    bannerBody: {
      scaleUnavailable:
        "The scale is not answering, so the weight on the screen is not a live reading. Weighing is blocked.",
      calibrationBlocked:
        "This scale is past its calibration date. The confirmation is blocked until it is calibrated.",
      orgatexUnavailable:
        "The OrgaTEX system cannot be reached. The weighing goes on and the write-back waits.",
      writebackPending:
        "The batch is weighed, but the write-back to OrgaTEX is waiting. It can be sent again.",
      printerUnavailable:
        "The ticket did not print. The batch stays weighed and the ticket can be printed again.",
      scannerUnavailable:
        "The badge reader is not working. Type the badge number instead.",
      recipeUnavailable:
        "The recipe could not be loaded, so there is nothing to weigh. Try again.",
      stationUnavailable:
        "The station could not complete this. Try again in a moment.",
    },

    /**
     * The severity words.
     *
     * They are what makes the state readable **without** the colour: a banner that is only red is a
     * banner an operator who cannot tell red from amber cannot read.
     */
    severity: {
      blocking: "Blocked",
      advisory: "Degraded",
      pending: "Pending",
    },

    /**
     * The degraded panel: the "what you can still do" half of every degraded state.
     */
    degraded: {
      /** The panel's heading. */
      title: "What still works",
      /** The line that introduces what is still possible. */
      working: "You can still:",
      /** The line that introduces what is not possible. */
      notWorking: "You cannot:",
      /** The words for the parts of the station the panel names. */
      parts: {
        weighing: "weigh",
        queue: "work through the batch queue",
        scanner: "scan labels",
        printer: "print tickets",
        orgatex: "write back to OrgaTEX",
      },
    },

    /** The key that tries the failed thing again. */
    retry: "Retry",
    /** What is shown while the retry is in flight. */
    retrying: "Retrying...",
    /** The heading of the panel that blocks a confirmation. */
    confirmationBlocked: "This weighing cannot be confirmed yet",
    /**
     * The fallback for a failure the station has no specific message for.
     *
     * A `500` and an unrecognised code land here, because the UI does not know what went wrong: the
     * API's error handler deliberately keeps the internal detail in the log.
     */
    stationFailed: "The station could not complete this.",
    /**
     * The message a failed call carries.
     *
     * The operator never reads this: the screen shows the operator's message above. It is here so
     * that a developer reading a log sees a word from the same table as everything else.
     */
    stationUnreachable: "The station could not be reached",
    /** The message a failed call carries when the station's answer could not be used. */
    unexpected: "The station answered {status}",
    /** The completion summary could not be read. */
    summaryUnavailable: "The summary is not available. Try again in a moment.",
    /** The completion summary could not be read, for some other reason. */
    summaryFailed: "The summary could not be read.",
    /**
     * A write the screen offered did not happen.
     *
     * It is a different message from the summary's, because the summary is still on the screen: a
     * printer that could not print did not take the weighing away.
     */
    writeFailed: "The request did not go through. Try again.",
    /** The write could not be made because the station could not be reached. */
    writeUnavailable:
      "The station could not be reached. Try again in a moment.",
  },

  /* ── The weighing screen's own groups (bolt 029) ─────────────────── */

  weigh: {
    header: {
      /** The header's own accessible name. */
      title: "Weighing header",
      /** Shown when there is no component to weigh. */
      noChemical: "No chemical is being weighed",
      /** The word that says the scale was chosen by the rule, not by the operator. */
      scaleMode: "automatic",
      /** The badge's label — what the badge is about. */
      scaleSelected: "Scale selected",
      /** Shown when the rule selected no scale. */
      noScale: "No scale selected",
      /** The lot in the meta line. */
      lot: "Lot {lot}",
      /** The container in the meta line. */
      container: "Container {container}",
      /** The tare in the meta line. */
      tare: "Tare {tare} mg",
    },
  },

  /**
   * The weighing route's own states.
   *
   * The route is the container that opens the session and hands the weighing screen its rule and
   * its scales, so it has two states of its own: it is opening something, and it could not.
   */
  weighing: {
    /** Shown while the session and the configuration are being read. */
    loading: "Opening the weighing session…",
    /** Shown when there is no batch open to weigh. */
    noBatch: "No batch is open. Choose one from the queue.",

    /**
     * Why the session could not be opened.
     *
     * Each one says what happened **and what the operator can do about it**, because a refusal an
     * operator cannot act on is a refusal the station should not have made. The owner's name is
     * filled in, because "somebody else" is not something an operator can act on either.
     */
    failures: {
      /** The batch is open with another operator. */
      ownedByAnother:
        "This batch is already being weighed by {operator}. Ask them to finish it, or choose another batch.",
      /** The station does not know the batch. */
      batchNotFound:
        "The station does not know this batch. Choose it from the queue again.",
      /** The recipe has nothing to weigh. */
      recipeEmpty:
        "This batch has no recipe to weigh. The recipe could not be read from OrgaTEX.",
      /** There is no signed-in operator to own the session. */
      noOperator: "Sign in before opening a weighing session.",
      /** The station could not be reached at all. */
      unreachable: "The station cannot be reached. Try again in a moment.",
      /** The station refused for a reason it did not name. */
      unknown: "The weighing session could not be opened. Try again.",
    },
  },

  preconditions: {
    /** The panel's heading. */
    title: "Preconditions",
    /** The three checks, by name. */
    identity: "Dyestuff identity",
    lot: "Lot",
    container: "Container",
    /**
     * The states, as the station names them.
     *
     * They are the station's own vocabulary, so the operator reads the same word the station
     * recorded.
     */
    states: {
      VERIFIED: "Verified",
      UNVERIFIED: "Not verified",
      CONFIRMED: "Confirmed",
      UNCONFIRMED: "Not confirmed",
    },
    /**
     * The glyphs that tell a met check from an unmet one without colour.
     *
     * A tick for a check that is met and a hollow ring for one that is not: two shapes that stay
     * apart in greyscale and on a monochrome terminal.
     */
    glyphs: {
      met: "✓",
      unmet: "○",
    },
    /** What each check is missing. */
    missing: {
      /** The dyestuff has not been scanned. */
      identity: "The dyestuff barcode has not been scanned.",
      /** The lot has not been confirmed; the proposed lot is named. */
      lot: "The lot has not been confirmed. Confirm the lot {lot}.",
      /** No container has been confirmed. */
      container: "No container has been confirmed.",
    },
    /** The keys that act on the three checks. */
    action: {
      verify: "Verify identity",
      confirmLot: "Confirm lot",
      confirmContainer: "Confirm container",
    },
    /** The wrong-dyestuff message. */
    mismatch:
      "This is not the dyestuff for the active component. Check the label and scan again.",
    /** The wrong-dyestuff message, with the code that was scanned. */
    mismatchWithCode:
      "This is not the dyestuff for the active component. Scanned {code}. Check the label and scan again.",
    /** Shown when the scanner cannot be read. */
    scanUnavailable: "The scanner is not working. Type the code instead.",
    /** The label of the dyestuff code field. */
    codeLabel: "Dyestuff code",
    /** The label of the container field. */
    containerLabel: "Container id or tag",
    /** Shown while a check is running. */
    working: "Checking...",
  },

  actions: {
    /** The keys' group, for a screen reader. */
    title: "Weighing actions",
    /** The four keys. */
    ok: "OK",
    retare: "Re-tare",
    quit: "Quit",
    override: "Supervisor override",
    /** The mockup's function-key labels. */
    fnF1: "F1",
    fnF2: "F2",
    fnF4: "F4",
    /**
     * Why the OK key is disabled, one for each reason.
     *
     * The reasons that come from the station keep the station's own codes as their keys, so the
     * word the operator reads is the station's own reason rather than the UI's guess at it.
     */
    reasons: {
      NO_ACTIVE_COMPONENT: "No component is being weighed.",
      PRECONDITIONS_MISSING: "The preconditions are not all met.",
      NO_READING: "There is no weight on the scale yet.",
      GATE_UNKNOWN:
        "The station has not said yet whether this weighing may be confirmed.",
      WEIGHT_OUT_OF_TOLERANCE:
        "The weight is not within the tolerance for this component.",
      WORKING: "The station is busy.",
      IDENTITY_UNVERIFIED:
        "The dyestuff has not been verified. Scan the dyestuff barcode of this component.",
      LOT_UNCONFIRMED:
        "The lot has not been confirmed. Confirm the lot for this dyestuff.",
      CONTAINER_UNCONFIRMED:
        "No container has been confirmed. Confirm or scan the container for this component.",
      READING_NOT_STABLE:
        "The weight is still settling. Wait for the reading to settle.",
      SCALE_UNAVAILABLE:
        "The scale is not available. The weight on the screen is not a live reading.",
      SCALE_OUT_OF_CALIBRATION:
        "The scale is past its calibration date. Weigh on another scale.",
      WRONG_SCALE:
        "The confirmation names a scale that the rule did not select for this component.",
      OVERRIDE_NOT_ALLOWED:
        "This weight is within the tolerance, so it does not need an override.",
    },
    /** Shown while a key's call is in flight. */
    working: "Working...",
  },

  quit: {
    /** The confirmation's heading. */
    title: "Quit this component?",
    /** What quitting does. */
    body: "Quitting abandons this attempt. The preconditions are cleared and no record is written.",
    /** The key that confirms the quit. */
    confirm: "Quit",
    /** The key that goes back. */
    cancel: "Keep weighing",
  },

  surplus: {
    /** The panel's heading. */
    title: "Over target",
    /** The surplus, as it is written on screen. */
    amount: "Surplus {amount}",
    /** The surplus, when there is no scale to format it with. */
    amountRaw: "Surplus {amount} mg",
    /** The surplus as a percentage of the target. */
    percent: "+{percent}% of target",
    /** Shown when there is no surplus. */
    none: "No surplus",
  },

  override: {
    /** The form's heading. */
    title: "Supervisor override",
    /** The badge field's label. */
    badgeLabel: "Supervisor badge",
    /** The PIN field's label. */
    pinLabel: "Supervisor PIN",
    /** The reason field's label. */
    reasonLabel: "Reason",
    /** The hint under the reason field. */
    reasonHint: "The reason is recorded with the weighing.",
    /** The key that sends the form. */
    submit: "Authorise",
    /** The key that goes back. */
    cancel: "Cancel",
    /** What the form is still missing. */
    missing: "The form needs: {fields}",
    /** Shown while the form is being sent. */
    working: "Authorising...",
    /** The refusal of the supervisor's credentials. */
    refused:
      "That badge or PIN is not right, or it is not a supervisor's. The weighing was not overridden.",
    /** The success message. */
    succeeded: "The override was authorised by {supervisor}.",
  },
});

/** The English table's type. A later language's table is checked against it. */
export type TextTable = typeof en;
