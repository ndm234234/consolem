import { Icon } from "../../../ui/Icon";
import { usePage } from "../view";
import { useNouns } from "./names";

/** Переход к карточке задания из строки, которая его запускает. */
export function OpenPart({ id }: { id: string }) {
  const { open } = usePage();
  const { part } = useNouns();
  const label = `Открыть ${part.acc}`;
  return (
    <button
      type="button"
      className="btn s btn-icon"
      aria-label={label}
      title={label}
      onClick={() => open({ type: "part", id })}
    >
      <Icon name="external-link" />
    </button>
  );
}
