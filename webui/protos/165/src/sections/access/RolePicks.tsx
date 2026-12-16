import { useAccess } from "./AccessProvider";
import { useWords } from "./useWords";

/** Роли с галочками: встроенную даёт только администратор. */
export function RolePicks({
  value,
  onToggle,
}: {
  value: readonly string[];
  onToggle: (id: string, on: boolean) => void;
}) {
  const words = useWords();
  const { state, admin } = useAccess();
  return (
    <div className="acc-ulist">
      {state.roles
        .filter((r) => admin || !r.global.unr)
        .map((r) => (
          <label key={r.id} className="acc-chk">
            <input type="checkbox" checked={value.includes(r.id)} onChange={(e) => onToggle(r.id, e.target.checked)} />{" "}
            <span>
              {r.name} <span className="sub">— {words.rights(r)}</span>
            </span>
          </label>
        ))}
    </div>
  );
}
