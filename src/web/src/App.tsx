import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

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
  /**
   * The screen to show first, by name.
   *
   * It is an addition beside the route table, not a change to it: when it is not given, the app
   * shows the first route, exactly as it did before. When it is given, the app shows the route it
   * names, so a screen that is not the first one in the table can still be the one the operator
   * arrives at.
   */
  readonly initialScreen?: string;
  /**
   * Called when a screen asks for another one.
   *
   * The batch queue screen uses it to hand the operator on to the weighing screen. The app holds the
   * current screen's name, so the change is one call and the screen that asks for it does not have
   * to know how the app routes.
   */
  readonly onScreenChange?: (screen: string) => void;
}

/** The app, with the providers the tree needs. */
export function App({
  client,
  session,
  routes,
  initialScreen,
  onScreenChange,
}: AppProps) {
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

  /**
   * The screen the app is showing.
   *
   * It is held here rather than in the screens themselves, so that a screen can ask for another one
   * without knowing how the app is put together. The name is the key of the route table.
   */
  const [screen, setScreen] = useState<string | null>(initialScreen ?? null);

  const changeScreen = useCallback(
    (next: string) => {
      setScreen(next);
      onScreenChange?.(next);
    },
    [onScreenChange],
  );

  return (
    <TextContext.Provider value={reader}>
      <SessionProvider store={store}>
        <StationApp
          client={api}
          session={store}
          routes={routes ?? {}}
          screen={screen}
          onScreenChange={changeScreen}
        />
      </SessionProvider>
    </TextContext.Provider>
  );
}

interface StationAppProps {
  readonly client: ApiClient;
  readonly session: SessionStore;
  readonly routes: Record<string, ReactNode>;
  /** The screen to show, by name, or null when the app has not been told. */
  readonly screen: string | null;
  /** Called when a screen asks for another one. */
  readonly onScreenChange: (screen: string) => void;
}

/** The app's body: the guard, then the shell. */
function StationApp({
  client,
  session,
  routes,
  screen,
  onScreenChange,
}: StationAppProps) {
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
      <RouteView
        routes={routes}
        client={client}
        screen={screen}
        onScreenChange={onScreenChange}
      />
    </AppShell>
  );
}

interface RouteViewProps {
  readonly routes: Record<string, ReactNode>;
  /** The API the screens talk to. */
  readonly client: ApiClient;
  /** The screen to show, by name, or null when the app has not been told. */
  readonly screen: string | null;
  /** Called when a screen asks for another one. */
  readonly onScreenChange: (screen: string) => void;
}

/**
 * The screen the app shows once the operator is signed in.
 *
 * The weighing screens are other bolts' work, so this bolt shows the first route it is given, or
 * an empty stage when there is none. The route table is here so those bolts add an entry and
 * nothing else.
 *
 * **When the app has been told which screen to show, that screen is the one it shows.** The named
 * screen is looked up in the same table, so a screen is added in exactly one place.
 */
function RouteView({ routes, client, screen, onScreenChange }: RouteViewProps) {
  const names = Object.keys(routes);
  const chosen = screen === null ? undefined : routes[screen];
  const firstName = names[0];
  const first =
    chosen ?? (firstName === undefined ? undefined : routes[firstName]);

  if (first === undefined) {
    return null;
  }

  return (
    <StationApiContext.Provider value={client}>
      <ScreenContext.Provider value={{ onScreenChange }}>
        {first}
      </ScreenContext.Provider>
    </StationApiContext.Provider>
  );
}

/** The way a screen asks for another one. */
export interface ScreenSwitcher {
  /** Asks for another screen, by the name it is known by in the route table. */
  readonly onScreenChange: (screen: string) => void;
}

const ScreenContext = createContext<ScreenSwitcher>({
  onScreenChange: () => undefined,
});

/**
 * The way a screen asks for another one.
 *
 * A screen that hands the operator on — the batch queue handing over to the weighing screen —
 * asks for the next screen by name and does not know how the app is put together. The app's route
 * table is the only place that knows what the names mean.
 */
export function useScreenSwitcher(): ScreenSwitcher {
  return useContext(ScreenContext);
}

/**
 * The API client, for the screens that are given as elements rather than as factories.
 *
 * The route table holds elements, so a screen cannot be handed the client as a prop when the table
 * is built. The client is therefore also published here, and a screen reads it with this hook.
 */
const StationApiContext = createContext<ApiClient | null>(null);

/**
 * The API client the screens talk to.
 *
 * A screen that is given as an element reads the client here rather than as a prop, so the route
 * table can stay a table of elements.
 */
export function useStationClient(): ApiClient {
  const client = useContext(StationApiContext);
  if (client === null) {
    throw new Error("The station client is not available here");
  }
  return client;
}
