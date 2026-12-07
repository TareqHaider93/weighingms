import { useText } from "../../text/use-text";
import { barcodeBars } from "./barcode-bars";
import { dateText, ticketWeight } from "./completion-format";

/** The ticket, as the mockup draws it. */
export interface TicketPreviewProps {
  /** The ticket, as the API sent it to the printer. Null before a print has been made. */
  readonly ticket: {
    readonly batchId: string;
    readonly orderNumber: string;
    readonly machine: string;
    readonly shade: string;
    readonly date: string;
    readonly operator: string;
    readonly statusLine: string;
    readonly barcode: string;
    readonly isReprint: boolean;
    readonly components: readonly {
      readonly name: string;
      readonly kind: "DYE" | "AUXILIARY";
      readonly target: { readonly value: string; readonly unit: string };
      readonly actual: { readonly value: string; readonly unit: string };
    }[];
  } | null;
  /**
   * The components of the summary, used to build the preview before the printer has answered.
   *
   * The preview is built from the **summary** rather than from the raw milligrams: the summary is
   * the read model over the stored records, and it carries the target and the actual of every
   * component. The values are formatted with the same rule the station's own ticket builder uses, so
   * the preview and the printed label agree.
   */
  readonly components?: readonly {
    readonly name: string;
    readonly kind: string;
    readonly targetMg: number;
    readonly actualMg: number;
  }[];
}

/**
 * The ticket preview: the label the operator is about to put on the container.
 *
 * **The preview is the API's own ticket when the printer has answered.** The `ticket` on the print
 * result is what was actually sent to the printer, with the printer's own quantity text and the
 * status line the ticket carries — including the override's reason when there was one. The screen
 * shows that rather than a second copy it made up.
 *
 * **Before the printer has answered**, the preview is built from the summary's components, because
 * the summary is the only thing the screen has. The quantities are formatted at the screen edge, in
 * the unit each component's kind is stated in.
 *
 * The ticket is drawn as the mockup draws it: a light paper panel in monospace, with dashed rules
 * between the sections.
 */
export function TicketPreview({ ticket, components = [] }: TicketPreviewProps) {
  const { t } = useText();

  const rows =
    ticket === null
      ? components.map((component) => ({
          name: component.name,
          target: ticketWeight(component.targetMg, component.kind),
          actual: ticketWeight(component.actualMg, component.kind),
        }))
      : ticket.components.map((component) => ({
          name: component.name,
          target: component.target,
          actual: component.actual,
        }));

  const shownDate = ticket === null ? null : dateText(ticket.date);
  const barcode = ticket?.barcode ?? "";
  const bars = barcodeBars(barcode);

  return (
    <figure className="ticket">
      <figcaption className="ticket-caption">
        {t("completion.ticketTitle")}
      </figcaption>
      <div className="ticket-title">{t("completion.ticketHeading")}</div>
      <hr />
      <div className="ticket-line">
        <span className="ticket-key">{t("completion.ticketBatch")}</span>
        <span className="ticket-value">{ticket?.batchId ?? ""}</span>
      </div>
      <div className="ticket-line">
        <span className="ticket-key">{t("completion.ticketOrder")}</span>
        <span className="ticket-value">{ticket?.orderNumber ?? ""}</span>
      </div>
      <div className="ticket-line">
        <span className="ticket-key">{t("completion.ticketMachine")}</span>
        <span className="ticket-value">{ticket?.machine ?? ""}</span>
      </div>
      <div className="ticket-line">
        <span className="ticket-key">{t("completion.ticketShade")}</span>
        <span className="ticket-value">{ticket?.shade ?? ""}</span>
      </div>
      <div className="ticket-line">
        <span className="ticket-key">{t("completion.ticketDate")}</span>
        <span className="ticket-value">{shownDate ?? ""}</span>
      </div>
      <div className="ticket-line">
        <span className="ticket-key">{t("completion.ticketOperator")}</span>
        <span className="ticket-value">{ticket?.operator ?? ""}</span>
      </div>
      <hr />
      <div className="ticket-head">
        <span>{t("completion.ticketComponents")}</span>
        <span>{t("completion.ticketTarget")}</span>
        <span>{t("completion.ticketActual")}</span>
      </div>
      {rows.map((row, index) => (
        <div
          className="ticket-line ticket-row"
          key={`${row.name}-${String(index)}`}
        >
          <span className="ticket-name">{row.name}</span>
          <span className="ticket-value">
            {row.target.value} {row.target.unit}
          </span>
          <span className="ticket-value">
            {row.actual.value} {row.actual.unit}
          </span>
        </div>
      ))}
      <hr />
      <div className="ticket-status">
        {ticket === null ? t("completion.ticketPending") : ticket.statusLine}
      </div>
      <div className="ticket-barcode" aria-hidden="true">
        {bars.map((width, index) => (
          <i
            key={`${String(index)}-${String(width)}`}
            style={{ width: `${String(width)}px` }}
          />
        ))}
      </div>
      <div className="ticket-barcode-value">{barcode}</div>
    </figure>
  );
}
