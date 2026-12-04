import type { ReactNode } from "react";

import type { ApiClient } from "../../api/api-client";
import { useSession } from "../../session/session-context";
import { useText } from "../../text/use-text";
import { Header } from "./Header";
import { StatusStrip } from "./StatusStrip";
import { createSystemClock, type Clock } from "./timer";
import { useDeviceStatus } from "./use-device-status";

export interface AppShellProps {
  /** The API the strip reads. */
  readonly client: ApiClient;
  /** The screen the shell shows below the header. */
  readonly children: ReactNode;
  /** The clock the strip's clock reads from. It is injected so a test can pin the time. */
  readonly clock?: Clock;
}

/**
 * The frame every weighing screen sits in: the header above, the status strip below.
 *
 * The strip is read while there is a session. A signed-out operator has no session to read with,
 * and the station's routes would refuse the call anyway, so the strip waits for the sign-in.
 *
 * The station's own name is a word from the text table, not a literal in the code, so a second
 * language can name the station in that language.
 */
export function AppShell({
  client,
  children,
  clock = createSystemClock(),
}: AppShellProps) {
  const { operator, batch, isSignedIn } = useSession();
  const { t, locale } = useText();
  const { strip, isFailed } = useDeviceStatus({
    client,
    isActive: isSignedIn,
  });

  return (
    <div className="screen">
      <Header
        station={t("common.stationName")}
        batch={batch}
        operator={operator}
      />
      <main className="stage">{children}</main>
      <StatusStrip
        strip={strip}
        isFailed={isFailed}
        nowMs={clock.now()}
        locale={locale}
      />
    </div>
  );
}
