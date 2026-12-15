import type { Page } from "../../../core/nav/rulesPage";
import { Icon } from "../../../ui/Icon";
import { usePage } from "../view";
import { useNouns } from "./names";

/** Переход к карточке задания или сценария из строки, которая его запускает. */
export function OpenObject({ page }: { page: Extract<Page, { type: "part" | "scenario" }> }) {
  const { open } = usePage();
  const { whole, part } = useNouns();
  const label = `Открыть ${page.type === "part" ? part.acc : whole.acc}`;
  return (
    <button type="button" className="btn s btn-icon" aria-label={label} title={label} onClick={() => open(page)}>
      <Icon name="external-link" />
    </button>
  );
}
