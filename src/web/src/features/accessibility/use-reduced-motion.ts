import { useEffect, useState } from "react";

import {
  createReducedMotionReader,
  type ReducedMotionReader,
} from "./reduced-motion";

export interface UseReducedMotionOptions {
  /** The reader that answers. It is injected so a test can answer either way. */
  readonly reader?: ReducedMotionReader;
}

/**
 * Whether the operator has asked for less motion.
 *
 * **The rule is asked for through the seam**, so a component test can put the terminal in either mode
 * without touching the browser's settings — jsdom does not evaluate `@media`, so a CSS media query
 * cannot be proved by a component test.
 *
 * **The answer is re-read when the setting changes.** The reader reports the change and the hook asks
 * it again: an operator who turns less motion on while the terminal is open sees the change at once,
 * rather than at the next reload.
 *
 * **The first answer is read when the state is built, not in an effect.** The state is seeded from the
 * reader, so the very first render already knows the answer — there is nothing to correct afterwards,
 * and a screen that flickered from "motion" to "no motion" would be worse than one that never moved.
 */
export function useReducedMotion({
  reader = createReducedMotionReader(),
}: UseReducedMotionOptions = {}): boolean {
  const [isReduced, setIsReduced] = useState<boolean>(() => reader.isReduced());

  useEffect(() => {
    if (typeof reader.subscribe !== "function") {
      return;
    }
    // The reader reports the change; the answer is read at that point rather than at the start.
    return reader.subscribe(() => {
      setIsReduced(reader.isReduced());
    });
  }, [reader]);

  return isReduced;
}
