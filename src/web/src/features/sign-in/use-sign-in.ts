import { useCallback, useEffect, useRef, useState } from "react";

import { ApiError, type ApiClient } from "../../api/api-client";
import type { BadgeScanReader } from "../../api/badge-scan";
import {
  isInvalidCredentials,
  signIn,
  type SignedInOperator,
} from "../../api/auth";
import type { SessionStore } from "../../session/session-store";
import { createRealTimer, type Timer } from "../app-shell/timer";

/**
 * The sign-in flow's logic, kept out of the component.
 *
 * The flow has two steps and a failure case, and all three are worth testing without a DOM: which
 * text the operator sees, whether the operator stays signed out, and what happens to the badge.
 *
 * The flow owns the PIN as well as the badge. That is what lets the wrong-PIN case clear the PIN
 * in one place: a PIN held by the component would have to be cleared by the component, and the
 * component would then have to know about the failure.
 */

/** Which step the sign-in screen is on. */
export type SignInStep = "badge" | "pin";

/** The error the screen is showing, if any. */
export type SignInError = "invalidCredentials" | "unreachable" | "failed";

/** The longest PIN the keypad accepts. */
export const MAX_PIN_LENGTH = 8;

/** What the sign-in screen shows and what it can do. */
export interface SignInState {
  readonly step: SignInStep;
  /** The badge number the operator has given, by scanning or by hand. */
  readonly badgeId: string;
  /** The digits entered so far. They are never shown in clear. */
  readonly pin: string;
  /** The error on screen, or null. */
  readonly error: SignInError | null;
  /** Whether a sign-in is in flight. */
  readonly isWorking: boolean;
  /**
   * Whether the badge reader is working.
   *
   * It is false until the station has answered a scan read, and it stays false when the station
   * refuses the read — which is what happens before the operator has a session. The manual badge
   * field is offered whenever it is false.
   */
  readonly isScannerReady: boolean;
  /** The badge is known and the PIN is being asked for. */
  readonly startPinStep: () => void;
  /** The operator typed a badge number. */
  readonly setBadgeId: (badgeId: string) => void;
  /** A digit was pressed on the keypad. */
  readonly appendDigit: (digit: string) => void;
  /** The backspace key was pressed: the last digit goes. */
  readonly deleteDigit: () => void;
  /** The clear key was pressed: every digit goes. */
  readonly clearPin: () => void;
  /** The operator submitted the PIN. */
  readonly submitPin: () => Promise<void>;
  /** The operator asked to scan a different badge. */
  readonly backToBadge: () => void;
  /** A badge scan arrived. It is ignored unless the screen is asking for a badge. */
  readonly onScan: (code: string) => void;
  /** Reads the scanner for a badge scan. */
  readonly pollForScan: () => Promise<void>;
}

/** The flow's dependencies. */
export interface SignInFlowOptions {
  readonly client: ApiClient;
  readonly session: SessionStore;
  /** The reader that hears about scanned badges. */
  readonly badgeScanReader: BadgeScanReader;
  /** How often the badge scan is looked for, in milliseconds. */
  readonly scanPollIntervalMs?: number;
  /** The timer the badge scan is looked for on. */
  readonly timer?: Timer;
}

/**
 * Builds the sign-in flow.
 *
 * The badge is kept when the PIN is wrong: the operator has already proved they hold the badge by
 * scanning it, and the PIN was the part they got wrong. Making them scan again for a typo is a
 * slow, error-prone loop on a shop floor.
 */
export function useSignIn({
  client,
  session,
  badgeScanReader,
  scanPollIntervalMs = 2_000,
  timer = createRealTimer(),
}: SignInFlowOptions): SignInState {
  const [step, setStep] = useState<SignInStep>("badge");
  const [badgeId, setBadgeId] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState<SignInError | null>(null);
  const [isWorking, setIsWorking] = useState(false);
  const [isScannerReady, setIsScannerReady] = useState(false);

  /**
   * The step, read by the poll without taking a dependency on it.
   *
   * The poll runs on a timer that is started once. The step changes as the operator moves between
   * the two steps, and the poll has to know the *current* step, not the one it was started with.
   * A ref is what carries the current value into a callback that was made earlier.
   *
   * The ref is written in an effect rather than during the render: a render must not change what a
   * ref holds, because the render may be thrown away. The effect runs after the step has actually
   * been committed, which is what the poll wants to know.
   */
  const stepRef = useRef<SignInStep>(step);
  useEffect(() => {
    stepRef.current = step;
  }, [step]);

  const startPinStep = useCallback(() => {
    setStep("pin");
    setError(null);
  }, []);

  const backToBadge = useCallback(() => {
    setStep("badge");
    setBadgeId("");
    setPin("");
    setError(null);
  }, []);

  const onScan = useCallback((code: string) => {
    const trimmed = code.trim();
    if (trimmed === "") {
      return;
    }
    // A scan only counts while the screen is asking for a badge. A badge scanned after the PIN
    // step has begun is not a new badge, and taking it would throw away the PIN being typed.
    if (stepRef.current !== "badge") {
      return;
    }
    setBadgeId(trimmed);
    setError(null);
    setStep("pin");
  }, []);

  const pollForScan = useCallback(async () => {
    const reading = await badgeScanReader.read();
    setIsScannerReady(reading.isReachable);
    for (const badge of reading.badgeIds) {
      onScan(badge);
      return;
    }
  }, [badgeScanReader, onScan]);

  /**
   * The poll loop.
   *
   * The loop lives here rather than in the component because the step lives here: the poll has to
   * know the current step, and a callback made in the component would keep the step it was made
   * with.
   */
  useEffect(() => {
    const handle = timer.start(() => {
      void pollForScan();
    }, scanPollIntervalMs);
    return () => {
      timer.stop(handle);
    };
  }, [timer, scanPollIntervalMs, pollForScan]);

  const appendDigit = useCallback((digit: string) => {
    setPin((current) => `${current}${digit}`.slice(0, MAX_PIN_LENGTH));
  }, []);

  const deleteDigit = useCallback(() => {
    setPin((current) => current.slice(0, -1));
  }, []);

  const clearPin = useCallback(() => {
    setPin("");
  }, []);

  const submitPin = useCallback(async () => {
    setIsWorking(true);
    setError(null);
    try {
      const result = await signIn(client, badgeId, pin);
      session.signIn(result.token, result.operator);
    } catch (cause) {
      setError(toSignInError(cause));
      // The PIN is cleared so the next attempt starts from nothing. The badge stays: the
      // operator proved they hold it.
      setPin("");
    } finally {
      setIsWorking(false);
    }
  }, [client, session, badgeId, pin]);

  return {
    step,
    badgeId,
    pin,
    error,
    isWorking,
    isScannerReady,
    startPinStep,
    setBadgeId: (value: string) => {
      setBadgeId(value);
      setError(null);
    },
    appendDigit,
    deleteDigit,
    clearPin,
    submitPin,
    backToBadge,
    onScan,
    pollForScan,
  };
}

/**
 * Which error the operator is shown.
 *
 * A wrong badge or a wrong PIN is one message, because the API says nothing about which of the two
 * was wrong — that is deliberate, so nobody can use the error to find out whether a badge exists.
 * An unreachable station is a different message, because nothing the operator did was wrong.
 */
export function toSignInError(cause: unknown): SignInError {
  if (isInvalidCredentials(cause)) {
    return "invalidCredentials";
  }
  if (cause instanceof ApiError && cause.isUnreachable) {
    return "unreachable";
  }
  return "failed";
}

/** The operator's name, for the header, once they are signed in. */
export type { SignedInOperator };
