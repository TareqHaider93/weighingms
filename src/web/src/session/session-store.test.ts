import { describe, expect, it } from "vitest";

import {
  createSessionStore,
  TOKEN_STORAGE_KEY,
  type TokenStorage,
} from "./session-store";

/** A storage that is a map, so the test can see what was kept. */
function mapStorage(): TokenStorage & { readonly items: Map<string, string> } {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => {
      items.set(key, value);
    },
    removeItem: (key) => {
      items.delete(key);
    },
  };
}

const OPERATOR = {
  operatorId: "OP-1",
  name: "R. Karim",
  role: "OPERATOR" as const,
};

describe("the session store", () => {
  it("starts with nobody signed in", () => {
    const store = createSessionStore(mapStorage());

    expect(store.getToken()).toBeNull();
    expect(store.getOperator()).toBeNull();
    expect(store.getBatch()).toBeNull();
  });

  it("keeps the token and the operator after a sign-in", () => {
    const store = createSessionStore(mapStorage());

    store.signIn("token-123", OPERATOR);

    expect(store.getToken()).toBe("token-123");
    expect(store.getOperator()).toEqual(OPERATOR);
  });

  it("keeps the token in session storage, under its own key", () => {
    const storage = mapStorage();
    const store = createSessionStore(storage);

    store.signIn("token-123", OPERATOR);

    expect(storage.items.get(TOKEN_STORAGE_KEY)).toBe("token-123");
  });

  it("forgets the token and the operator after a sign-out", () => {
    const storage = mapStorage();
    const store = createSessionStore(storage);
    store.signIn("token-123", OPERATOR);

    store.signOut();

    expect(store.getToken()).toBeNull();
    expect(store.getOperator()).toBeNull();
    expect(storage.items.has(TOKEN_STORAGE_KEY)).toBe(false);
  });

  it("keeps the open batch", () => {
    const store = createSessionStore(mapStorage());

    store.setBatch({
      batchId: "B-24187",
      orderNumber: "SO-9931",
      machine: "JET-04",
      shade: "Teal 4C",
    });

    expect(store.getBatch()).toEqual({
      batchId: "B-24187",
      orderNumber: "SO-9931",
      machine: "JET-04",
      shade: "Teal 4C",
    });
  });

  it("clears the open batch", () => {
    const store = createSessionStore(mapStorage());
    store.setBatch({ batchId: "B-24187" });

    store.setBatch(null);

    expect(store.getBatch()).toBeNull();
  });

  it("tells its listeners when the session changes", () => {
    const store = createSessionStore(mapStorage());
    let changes = 0;
    store.subscribe(() => {
      changes += 1;
    });

    store.signIn("token-123", OPERATOR);
    store.setBatch({ batchId: "B-24187" });
    store.signOut();

    expect(changes).toBe(3);
  });

  it("stops telling a listener that has unsubscribed", () => {
    const store = createSessionStore(mapStorage());
    let changes = 0;
    const stop = store.subscribe(() => {
      changes += 1;
    });

    stop();
    store.signIn("token-123", OPERATOR);

    expect(changes).toBe(0);
  });

  it("works with no storage at all, so it can be built without a DOM", () => {
    const store = createSessionStore(null);

    store.signIn("token-123", OPERATOR);

    expect(store.getOperator()).toEqual(OPERATOR);
  });
});
