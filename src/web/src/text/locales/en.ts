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

  /** The recipe rail (mockup elements E4 and E5). */
  rail: {
    /** The rail's heading: the recipe's own name. */
    title: "Recipe",
    /** The heading's count line, e.g. "2 of 5 components weighed". */
    progress: "{done} of {total} components weighed",
    /** The label of the accessible description of the whole rail. */
    label: "Recipe components",
    /** The accessible description of one row. */
    rowLabel: "{name}, {code}, target {target}, {state}",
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
    /** The label of the scale a component is weighed on. */
    scaleLabel: "Scale {scale}",
    /** The label of the row's actual weight. */
    actualLabel: "Actual",
  },

  /** The live readout (mockup element E7). */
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

  /** The band bar (mockup element E8). */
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

  /** The status line and its hints (mockup element E9). */
  status: {
    /** The accessible description of the status line. */
    label: "Weighing status",
    /** The situations that are not the three-state message. */
    situations: {
      SCALE_UNAVAILABLE:
        "The scale is not answering. The weight on the screen is not a live reading.",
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
    /** What is shown while a choice is in flight. */
    working: "Loading...",
  },

  /** One chemical's row in the recipe. */
  chemical: {
    /** The name of the quantity column, for a screen reader. */
    quantityLabel: "Target quantity",
    /** The name of the quantity cell, when the component has been weighed. */
    actualLabel: "Weighed quantity",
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
  },
});

/** The English table's type. A later language's table is checked against it. */
export type TextTable = typeof en;
