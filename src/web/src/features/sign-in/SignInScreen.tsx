import type { ApiClient } from "../../api/api-client";
import {
  createBadgeScanReader,
  type BadgeScanReader,
} from "../../api/badge-scan";
import type { SessionStore } from "../../session/session-store";
import { useText } from "../../text/use-text";
import { createRealTimer, type Timer } from "../app-shell/timer";
import { PinKeypad } from "./PinKeypad";
import { useSignIn } from "./use-sign-in";

export interface SignInScreenProps {
  readonly client: ApiClient;
  readonly session: SessionStore;
  /**
   * The reader that hears about scanned badges.
   *
   * It is injected so the test can hand in a reader that answers a badge scan, and so a later bolt
   * that gives the API an unauthenticated badge-scan route can supply a different reader without
   * this screen changing.
   */
  readonly badgeScanReader?: BadgeScanReader;
  /** How often the badge scan is looked for, in milliseconds. */
  readonly scanPollIntervalMs?: number;
  /**
   * The timer the badge scan is looked for on.
   *
   * It is injected so the test can fire the poll by hand: no test waits for a scan to arrive, and
   * no test can be flaky because of how fast the machine is.
   */
  readonly timer?: Timer;
}

/**
 * The sign-in screen: a badge scan prompt and a large-touch PIN keypad.
 *
 * The badge may be scanned or keyed in by hand. The manual entry is always there, because a
 * scanner that is not working must not stop the operator working; when the scanner is known to be
 * down the screen says so and points at the manual field.
 *
 * The screen never decides whether the operator is signed in. It asks the station, and the app's
 * guard shows the weighing screens only once the session says so.
 */
export function SignInScreen({
  client,
  session,
  badgeScanReader,
  scanPollIntervalMs = 2_000,
  timer = createRealTimer(),
}: SignInScreenProps) {
  const { t } = useText();
  const reader = badgeScanReader ?? createBadgeScanReader(client);
  const flow = useSignIn({
    client,
    session,
    badgeScanReader: reader,
    scanPollIntervalMs,
    timer,
  });

  const errorText =
    flow.error === null
      ? null
      : flow.error === "invalidCredentials"
        ? t("errors.invalidCredentials")
        : flow.error === "unreachable"
          ? t("errors.unreachable")
          : t("errors.signInFailed");

  return (
    <section className="signin" aria-labelledby="signin-heading">
      <h1 id="signin-heading" className="signin-title">
        {t("signIn.title")}
      </h1>

      {flow.step === "badge" ? (
        <div className="signin-step">
          <div className="scan-prompt">
            <div className="beam" aria-hidden="true" />
            <div>
              <div className="big">{t("signIn.badgePrompt")}</div>
              <div className="sm">{t("signIn.badgeHint")}</div>
            </div>
          </div>

          {flow.isScannerReady ? null : (
            <p className="notice" role="status">
              {t("signIn.scannerUnavailable")}
            </p>
          )}

          <label className="field">
            <span className="field-label">{t("signIn.badgeLabel")}</span>
            <input
              className="field-input"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={flow.badgeId}
              placeholder={t("signIn.badgePlaceholder")}
              onChange={(event) => {
                flow.setBadgeId(event.target.value);
              }}
            />
          </label>

          <button
            type="button"
            className="key key-wide key-primary"
            onClick={flow.startPinStep}
            disabled={flow.badgeId.trim() === ""}
          >
            {t("signIn.submit")}
          </button>

          {errorText === null ? null : (
            <p className="error" role="alert">
              {errorText}
            </p>
          )}
        </div>
      ) : (
        <div className="signin-step">
          <div className="scan-prompt">
            <div>
              <div className="big">{t("signIn.pinPrompt")}</div>
              <div className="sm">{t("signIn.pinHint")}</div>
            </div>
          </div>

          {/*
           * The badge is shown on the PIN step as well.
           *
           * The operator has to know which badge they are signing in as before they type their
           * PIN, and a badge that was scanned rather than typed is the one they are most likely to
           * want to check.
           */}
          <p className="badge-line">
            {t("signIn.badgeLabel")} <b>{flow.badgeId}</b>
          </p>

          <PinKeypad
            pin={flow.pin}
            onDigit={flow.appendDigit}
            onDelete={flow.deleteDigit}
            onClear={flow.clearPin}
            isDisabled={flow.isWorking}
          />

          <div className="signin-actions">
            <button
              type="button"
              className="key key-wide key-primary"
              onClick={() => {
                void flow.submitPin();
              }}
              disabled={flow.isWorking || flow.pin === ""}
            >
              {flow.isWorking ? t("signIn.working") : t("signIn.submit")}
            </button>
            <button
              type="button"
              className="key key-wide key-ghost"
              onClick={flow.backToBadge}
              disabled={flow.isWorking}
            >
              {t("signIn.useAnotherBadge")}
            </button>
          </div>

          {errorText === null ? null : (
            <p className="error" role="alert">
              {errorText}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
