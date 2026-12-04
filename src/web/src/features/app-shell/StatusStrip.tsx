import type {
  DeviceId,
  DeviceState,
  DeviceStrip,
} from "../../api/device-status";
import { useText } from "../../text/use-text";
import { formatClock } from "./format-clock";

export interface StatusStripProps {
  /** The strip as last read, or null before the first answer arrives. */
  readonly strip: DeviceStrip | null;
  /** Whether the last read failed. */
  readonly isFailed: boolean;
  /** The current instant, in milliseconds since the epoch. */
  readonly nowMs: number;
  /** The language being shown. */
  readonly locale: string;
}

/**
 * The status strip: both scales, the scanner, the printer, the OrgaTEX link, the language and the
 * clock (mockup element E15).
 *
 * The state is shown as a **word** and not only as a coloured dot, and the dot's shape differs per
 * state, so the strip can be read in greyscale — the unit brief asks for exactly that.
 *
 * The OrgaTEX indicator carries the moment the station last heard from the outside system, so it is
 * rendered apart from the four devices. The four devices are rendered in the order the strip shows
 * them, which is the order the API gives them in.
 */
export function StatusStrip({
  strip,
  isFailed,
  nowMs,
  locale,
}: StatusStripProps) {
  const { t } = useText();

  return (
    <div
      className="strip"
      role="status"
      aria-label={t("strip.label")}
      data-failed={isFailed ? "true" : "false"}
    >
      {strip === null ? null : (
        <>
          {strip.indicators.map((indicator) =>
            indicator.deviceId === "orgatex" ? null : (
              <DeviceStat
                key={indicator.deviceId}
                deviceId={indicator.deviceId}
                state={indicator.state}
              />
            ),
          )}
          <OrgatexStat linkAt={strip.orgatexLinkAt} />
        </>
      )}

      <span className="spacer" />

      {isFailed ? (
        <span className="stat stat-failed">
          {t("errors.statusUnavailable")}
        </span>
      ) : null}

      <span className="stat">
        {t("common.language")} {locale.toUpperCase()}
      </span>
      <span className="stat stat-clock">{formatClock(nowMs)}</span>
    </div>
  );
}

interface DeviceStatProps {
  readonly deviceId: DeviceId;
  readonly state: DeviceState;
}

/** One indicator on the strip. */
function DeviceStat({ deviceId, state }: DeviceStatProps) {
  const { t, tf } = useText();
  const deviceName = t(`strip.devices.${deviceId}`);
  const stateName = t(`strip.states.${state}`);
  const separator = t("common.separator");

  return (
    <span
      className="stat"
      data-device={deviceId}
      data-state={state}
      title={tf("strip.deviceLabel", { device: deviceName, state: stateName })}
    >
      <span className={`dot dot-${state.toLowerCase()}`} aria-hidden="true" />
      {deviceName} {separator} {stateName}
    </span>
  );
}

interface OrgatexStatProps {
  readonly linkAt: string | null;
}

/**
 * The OrgaTEX indicator, with the moment the station last heard from it.
 *
 * The link time is shown beside the indicator when there is one. There is no time to show when the
 * station has never heard from the outside system, so the strip says so instead of leaving a gap.
 */
function OrgatexStat({ linkAt }: OrgatexStatProps) {
  const { t, tf } = useText();
  const separator = t("common.separator");

  if (linkAt === null) {
    return (
      <span className="stat" data-device="orgatex">
        <span className="dot dot-unknown" aria-hidden="true" />
        {t("strip.devices.orgatex")} {separator} {t("strip.notLinked")}
      </span>
    );
  }

  return (
    <span className="stat" data-device="orgatex">
      <span className="dot dot-ready" aria-hidden="true" />
      {t("strip.devices.orgatex")} {separator}{" "}
      {tf("strip.linked", { time: formatClock(Date.parse(linkAt)) })}
    </span>
  );
}
