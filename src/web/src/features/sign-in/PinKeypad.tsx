import { useText } from "../../text/use-text";

export interface PinKeypadProps {
  /** The digits entered so far. They are never shown in clear. */
  readonly pin: string;
  /** A digit was pressed. */
  readonly onDigit: (digit: string) => void;
  /** The backspace key was pressed: the last digit goes. */
  readonly onDelete: () => void;
  /** The clear key was pressed: every digit goes. */
  readonly onClear: () => void;
  /** Whether the keypad is busy with a sign-in. */
  readonly isDisabled?: boolean;
}

/**
 * The keys of the keypad, in the order they are shown.
 *
 * The order is the shop-floor order: the digits reach the operator's hand the same way every time,
 * so the muscle memory is worth something. `clear` and `delete` are the two non-digit keys.
 */
const KEYS = [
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
  "0",
  "delete",
] as const;

/** How many masked digits the preview shows before anything is typed. */
export const PIN_PREVIEW_DIGITS = 4;

/**
 * The PIN keypad: large touch targets, and fully keyboard-operable.
 *
 * Every key is a real button, so an operator with a keyboard or a switch can work it, and a screen
 * reader announces each one. The keys are big enough for a gloved hand on a shop floor (NFR-07
 * asks for 15 mm; these are larger).
 *
 * The digits and the two glyphs come from the text table. A keypad is the one place where the
 * characters are the content, and a language may want to write its digits differently.
 */
export function PinKeypad({
  pin,
  onDigit,
  onDelete,
  onClear,
  isDisabled = false,
}: PinKeypadProps) {
  const { t } = useText();
  const mask = t("keypad.mask");

  return (
    <div className="keypad" role="group" aria-label={t("signIn.keypadLabel")}>
      <div
        className="pin-preview"
        aria-label={t("signIn.pinPreviewLabel")}
        role="status"
      >
        {mask.repeat(Math.max(pin.length, PIN_PREVIEW_DIGITS))}
      </div>

      <div className="keypad-keys">
        {KEYS.map((key) => {
          if (key === "clear") {
            return (
              <button
                key={key}
                type="button"
                className="key key-wide key-ghost"
                onClick={onClear}
                disabled={isDisabled}
              >
                {t("signIn.clear")}
              </button>
            );
          }
          if (key === "delete") {
            return (
              <button
                key={key}
                type="button"
                className="key key-wide key-ghost"
                onClick={onDelete}
                disabled={isDisabled}
                aria-label={t("signIn.backspace")}
              >
                {t("keypad.backspaceGlyph")}
              </button>
            );
          }
          return (
            <button
              key={key}
              type="button"
              className="key key-digit"
              onClick={() => {
                onDigit(key);
              }}
              disabled={isDisabled}
            >
              {t(`keypad.digits.${key}`)}
            </button>
          );
        })}
      </div>
    </div>
  );
}
