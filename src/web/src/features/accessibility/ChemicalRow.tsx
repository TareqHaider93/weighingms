import { useText } from "../../text/use-text";

export interface ChemicalRowProps {
  /** The chemical's name, as the API sent it. */
  readonly name: string;
  /** The chemical's code, as the API sent it. */
  readonly code?: string;
  /** The quantity to weigh, already formatted, with its unit. */
  readonly quantity: string;
  /** The quantity actually weighed, when the component is done. */
  readonly actual?: string | null;
  /** Where the component sits in the recipe. */
  readonly state?: "done" | "active" | "pending";
}

/**
 * One chemical's row in the recipe.
 *
 * **The story's edge case is the reason this component exists:** *"Very long chemical names → Wrap
 * without hiding the quantity."* A dyestuff's name is a trade name, and a trade name can be thirty
 * characters long; the quantity beside it is the number the operator is working to.
 *
 * **So the name wraps and the quantity does not.** The name's cell is allowed to wrap onto as many
 * lines as it needs, and the quantity's cell is `nowrap` and keeps its own width. A quantity that
 * wrapped, or was pushed off the row by a long name, would be a quantity the operator could not read
 * at a glance — which is the one thing the row is for.
 *
 * **The name is text, never markup.** The name comes from the API, and the API's strings are not
 * trusted to be anything but text: React escapes them, and the row is built from elements rather than
 * from a string of HTML. The mockup builds this row with `innerHTML`; that does not carry over.
 */
export function ChemicalRow({
  name,
  code,
  quantity,
  actual = null,
  state = "pending",
}: ChemicalRowProps) {
  const { t } = useText();

  return (
    <div className="chemical" data-state={state}>
      <span className="chemical-name">
        {name}
        {code === undefined ? null : (
          <span className="chemical-code">{code}</span>
        )}
      </span>
      <span
        className="chemical-quantity"
        title={t("chemical.quantityLabel")}
        aria-label={`${t("chemical.quantityLabel")}: ${quantity}`}
      >
        {quantity}
      </span>
      {actual === null ? null : (
        <span
          className="chemical-actual"
          aria-label={`${t("chemical.actualLabel")}: ${actual}`}
        >
          {actual}
        </span>
      )}
    </div>
  );
}
