import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import type { SignedInOperator } from "../api/auth";
import type { BatchContext, SessionStore } from "./session-store";

/**
 * React's view of the session.
 *
 * The store is the truth; this only mirrors it so the shell re-renders when it changes. The store's
 * own `subscribe` is what tells the mirror that something changed — nothing here polls for it.
 */
export interface SessionContextValue {
  /** The signed-in operator, or null. */
  readonly operator: SignedInOperator | null;
  /** The open batch, or null. */
  readonly batch: BatchContext | null;
  /** Whether somebody is signed in. */
  readonly isSignedIn: boolean;
}

const SessionContext = createContext<SessionContextValue>({
  operator: null,
  batch: null,
  isSignedIn: false,
});

export interface SessionProviderProps {
  readonly store: SessionStore;
  readonly children: ReactNode;
}

/** Gives the tree below it the session. */
export function SessionProvider({ store, children }: SessionProviderProps) {
  /**
   * The mirror of the store.
   *
   * The state is seeded from the store when the provider mounts, so the first render already knows
   * who is signed in. After that the store's own `subscribe` is what tells the mirror that
   * something changed: the effect only subscribes, and the mirror is written in the callback
   * rather than in the effect's body. Writing it in the effect's body would be a second render
   * that says nothing the first one did not already say.
   */
  const [value, setValue] = useState<SessionContextValue>(() => ({
    operator: store.getOperator(),
    batch: store.getBatch(),
    isSignedIn: store.getOperator() !== null,
  }));

  useEffect(() => {
    return store.subscribe(() => {
      setValue({
        operator: store.getOperator(),
        batch: store.getBatch(),
        isSignedIn: store.getOperator() !== null,
      });
    });
  }, [store]);

  const memoised = useMemo(() => value, [value]);

  return (
    <SessionContext.Provider value={memoised}>
      {children}
    </SessionContext.Provider>
  );
}

/** The session for the component's part of the tree. */
export function useSession(): SessionContextValue {
  return useContext(SessionContext);
}
