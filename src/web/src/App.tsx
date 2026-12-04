import { useEffect, useMemo, useState, type ReactNode } from "react";

import { createApiClient, type ApiClient } from "./api/api-client";
import { readCurrentOperator } from "./api/auth";
import { AppShell } from "./features/app-shell/AppShell";
import { SignInScreen } from "./features/sign-in/SignInScreen";
import { SessionProvider, useSession } from "./session/session-context";
import { createSessionStore, type SessionStore } from "./session/session-store";
import { TextContext, createTextReader } from "./text/use-text";

/**
 * The app.
 *
 * The guard is the whole of story 002's third criterion: a signed-out operator is sent to sign-in,
 * so the sign-in screen is what the app renders — not a modal over a weighing screen. The operator
 * therefore cannot see a weighing screen at all without a session, which is the same rule the API
 * keeps on its side.
 */

/** The API's address, read from the build. */
export const API_BASE_URL = import.meta.env["VITE_API_BASE_URL"] ?? "/api";

export interface AppProps {
  /** The API client the app talks to. It is injected so the tests can answer for the API. */
  readonly client?: ApiClient;
  /** The session the app keeps. */
  readonly session?: SessionStore;
  /** The screens the app can show, by name. */
  readonly routes?: Record<string, ReactNode>;
}

/** The app, with the providers the tree needs. */
export function App({ client, session, routes }: AppProps) {
  const store = useMemo(() => session ?? createSessionStore(), [session]);
  const api = useMemo(
    () =>
      client ??
      createApiClient({
        baseUrl: API_BASE_URL,
        getToken: () => store.getToken(),
      }),
    [client, store],
  );
  const reader = useMemo(() => createTextReader(), []);

  return (
    <TextContext.Provider value={reader}>
      <SessionProvider store={store}>
        <StationApp client={api} session={store} routes={routes ?? {}} />
      </SessionProvider>
    </TextContext.Provider>
  );
}

interface StationAppProps {
  readonly client: ApiClient;
  readonly session: SessionStore;
  readonly routes: Record<string, ReactNode>;
}

/** The app's body: the guard, then the shell. */
function StationApp({ client, session, routes }: StationAppProps) {
  const { isSignedIn } = useSession();
  const [isChecked, setIsChecked] = useState(false);

  useEffect(() => {
    let isRunning = true;

    /**
     * Whether the held token still names a signed-in operator.
     *
     * A token in storage may be expired or revoked, so the app asks the station who it belongs to.
     * A failure means there is no session: the operator is signed out.
     */
    const check = async (): Promise<void> => {
      if (session.getToken() === null) {
        if (isRunning) {
          setIsChecked(true);
        }
        return;
      }
      try {
        const operator = await readCurrentOperator(client);
        if (!isRunning) {
          return;
        }
        session.signIn(session.getToken() ?? "", operator);
      } catch {
        if (isRunning) {
          session.signOut();
        }
      } finally {
        if (isRunning) {
          setIsChecked(true);
        }
      }
    };

    void check();
    return () => {
      isRunning = false;
    };
  }, [client, session]);

  // The app shows nothing until it knows whether there is a session. Showing the sign-in screen
  // first and then the weighing screen would flash the wrong one at every start-up.
  if (!isChecked) {
    return <div className="screen" />;
  }

  if (!isSignedIn) {
    return (
      <div className="screen">
        <main className="stage stage-signin">
          <SignInScreen client={client} session={session} />
        </main>
      </div>
    );
  }

  return (
    <AppShell client={client}>
      <RouteView routes={routes} />
    </AppShell>
  );
}

interface RouteViewProps {
  readonly routes: Record<string, ReactNode>;
}

/**
 * The screen the app shows once the operator is signed in.
 *
 * The weighing screens are other bolts' work, so this bolt shows the first route it is given, or
 * an empty stage when there is none. The route table is here so those bolts add an entry and
 * nothing else.
 */
function RouteView({ routes }: RouteViewProps) {
  const names = Object.keys(routes);
  const first = names[0];
  if (first === undefined) {
    return null;
  }
  return <>{routes[first]}</>;
}
