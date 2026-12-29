import { useId } from "react";

interface Props {
  label: string;
  hint: string;
  /** Галочка сейчас ничего не даст или даст не то */
  warn?: string;
  on: boolean;
  onChange: (on: boolean) => void;
}
/** Галочка со своей подписью: уточняет поля шага, а не заменяет их. */
export function CheckFlag({ label, hint, warn = "", on, onChange }: Props) {
  const id = useId();
  return (
    <div className="st-check">
      <label className="rl-flag">
        <input
          type="checkbox"
          checked={on}
          aria-describedby={[hint && `${id}hint`, warn && `${id}warn`].filter(Boolean).join(" ") || undefined}
          onChange={() => onChange(!on)}
        />{" "}
        {label}
      </label>
      {hint && (
        <div className="sub" id={`${id}hint`}>
          {hint}
        </div>
      )}
      {warn && (
        <div className="sub st-warn" id={`${id}warn`} role="status">
          {warn}
        </div>
      )}
    </div>
  );
}
