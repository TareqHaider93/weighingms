import type { SignedInOperator } from "../api/auth";

/**
 * The station's session: who is signed in, and which batch is open.
 *
 * The store sits outside React so that the API client and the components agree on one token. A
 * token held in a React state variable would be a second copy of the truth, and the two copies
 * would drift the moment a sign-in and a call happened in the same tick.
 *
 * The token is kept in `sessionStorage`, not `localStorage`. The station is a shared terminal:
 * closing the tab should end the session, and `localStorage` would leave the next operator's shift
 * signed in as the previous one.
 */

/** The batch the operator is working on, and the context the header shows. */
export interface BatchContext {
  readonly batchId: string;
  readonly orderNumber?: string;
  readonly machine?: string;
  readonly shade?: string;
}

/** Where the session is kept between reloads. */
export interface TokenStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** The key the token is kept under. */
export const TOKEN_STORAGE_KEY = "weighingms.session.token";

/** The station's session. */
export interface SessionStore {
  /** The session token, or null when nobody is signed in. */
  readonly getToken: () => string | null;
  /** The signed-in operator, or null when nobody is signed in. */
  readonly getOperator: () => SignedInOperator | null;
  /** The open batch, or null when no batch is selected. */
  readonly getBatch: () => BatchContext | null;
  /** Records a successful sign-in. */
  readonly signIn: (token: string, operator: SignedInOperator) => void;
  /** Records that the operator signed out. The token is removed. */
  readonly signOut: () => void;
  /** Records the open batch, or clears it when there is none. */
  readonly setBatch: (batch: BatchContext | null) => void;
  /** Subscribes to changes, so the shell can re-render when the session changes. */
  readonly subscribe: (listener: () => void) => () => void;
}

/** What the session looks like when nobody is signed in. */
export interface SessionState {
  readonly operator: SignedInOperator | null;
  readonly batch: BatchContext | null;
}

/**
 * Builds the session store.
 *
 * The storage is injected so the test can hand in a map instead of the browser's
 * `sessionStorage`, and so the store can be built without a DOM at all.
 */
export function createSessionStore(
  storage: TokenStorage | null = browserSessionStorage(),
): SessionStore {
  let operator: SignedInOperator | null = null;
  let batch: BatchContext | null = null;
  // The token is held in memory as well as in the storage. The memory copy is the one the app
  // reads while the tab is open, so a sign-in is visible at once; the storage copy is what
  // survives a reload. The storage is where the token comes from when the store is built.
  let token: string | null = storage?.getItem(TOKEN_STORAGE_KEY) ?? null;
  const listeners = new Set<() => void>();

  function notify(): void {
    for (const listener of listeners) {
      listener();
    }
  }

  return {
    getToken: () => token,

    getOperator: () => operator,

    getBatch: () => batch,

    signIn(nextToken, signedInOperator) {
      token = nextToken;
      operator = signedInOperator;
      storage?.setItem(TOKEN_STORAGE_KEY, nextToken);
      notify();
    },

    signOut() {
      token = null;
      operator = null;
      storage?.removeItem(TOKEN_STORAGE_KEY);
      notify();
    },

    setBatch(next) {
      batch = next;
      notify();
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** The browser's `sessionStorage`, or null when there is no browser. */
function browserSessionStorage(): TokenStorage | null {
  if (typeof window === "undefined" || window.sessionStorage === undefined) {
    return null;
  }
  return window.sessionStorage;
}
