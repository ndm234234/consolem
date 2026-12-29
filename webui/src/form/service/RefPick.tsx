import { useDeferredValue, useId, useState } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { matches } from "../../ui/pages";
import { Button } from "../../ui/Button";
import { useNames } from "../RefField";
import { PickWindow } from "./PickWindow";

interface SingleProps {
  label: string;
  value: string;
  list: readonly Unit[] | undefined;
  disabled?: boolean;
  onChange: (uid: string) => void;
}
/** Одна ссылка на объект: список «Не выбран» и кандидаты. */
export function RefSelect({ label, value, list, disabled = false, onChange }: SingleProps) {
  const t = useT();
  const id = useId();
  const names = useNames(value && !list?.some((u) => u.uid === value) ? [value] : []);
  const gone = value && !list?.some((u) => u.uid === value);
  return (
    <div>
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        <option value="">{t("acs.ref.none")}</option>
        {gone && <option value={value}>{names.get(value) ?? value}</option>}
        {list?.map((u) => (
          <option key={u.uid} value={u.uid}>
            {u.name}
          </option>
        ))}
      </select>
    </div>
  );
}

interface MultiProps {
  label: string;
  value: readonly string[];
  list: readonly Unit[] | undefined;
  max: number;
  disabled?: boolean;
  onChange: (uids: string[]) => void;
}
/** Несколько ссылок: сколько выбрано и «Выбрать…» — окно с галочками. */
export function RefMulti({ label, value, list, max, disabled = false, onChange }: MultiProps) {
  const t = useT();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const q = useDeferredValue(typed);
  const names = useNames([...value]);
  const known = new Map((list ?? []).map((u) => [u.uid, u.name]));
  const nameOf = (uid: string) => known.get(uid) ?? names.get(uid) ?? "";
  const shown = value.map(nameOf).filter(Boolean);
  const sum = value.length
    ? `${shown.slice(0, 2).join(", ")}${value.length > 2 ? ` ${t("acs.ref.more", { n: value.length - 2 })}` : ""}`
    : t("acs.ref.empty");
  return (
    <div>
      <label htmlFor={id}>{label}</label>
      <div className="acs-multi">
        <span id={id} className="acs-multi-sum" title={value.length > 2 ? shown.join(", ") : undefined}>
          {sum}
        </span>
        <Button small disabled={disabled} onClick={() => setOpen(true)}>
          {t("acs.ref.choose")}
        </Button>
      </div>
      {open && (
        <PickWindow
          title={label}
          items={list?.filter((u) => matches(q, u.name))}
          initial={value}
          names={names}
          max={max}
          q={typed}
          onQ={setTyped}
          action={(n) => t("acs.ref.pick", { n })}
          onClose={() => setOpen(false)}
          onPick={(chosen) => {
            onChange(chosen);
            setOpen(false);
          }}
        />
      )}
    </div>
  );
}
