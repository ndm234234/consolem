import { useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { Labeled } from "./Controls";
import { depthHours, depthIn, depthText, depthUnit, type DepthUnit } from "./depth";
import "./role.css";

interface Props {
  /** Часы; 0 — без ограничения */
  hours: number;
  disabled: boolean;
  onChange: (hours: number) => void;
  /** В поле — не число: мастер не идёт дальше, пока его не исправят */
  onBad?: (bad: boolean) => void;
}
/** Глубина архива: число и единица. Одна смена единицы хранимое значение не меняет. */
export function DepthField({ hours, disabled, onChange, onBad }: Props) {
  const t = useT();
  const [typed, setTyped] = useState<string | null>(null);
  const [picked, setPicked] = useState<DepthUnit | null>(null);
  const unit = picked ?? depthUnit(hours);
  const now = depthIn(hours, unit);
  // Значение не целое в этой единице, а нового не ввели: пустое поле — не «без ограничения»
  const keeps = (text: string | null, u: DepthUnit) => depthIn(hours, u) === null && !text?.trim();
  const read = (text: string | null, u: DepthUnit) => (text === null || keeps(text, u) ? hours : depthHours(text, u));
  const kept = keeps(typed, unit);
  const next = read(typed, unit);
  const save = () => {
    if (next === null) return;
    setTyped(null);
    setPicked(null);
    if (next !== hours) onChange(next);
  };
  const hint = () => {
    if (next === null) return t("access.role.depth.bad");
    if (kept) return t("access.role.depth.keep", { now: depthText(hours, t) });
    return t(next ? "access.role.depth.hint" : "access.role.depth.none");
  };
  return (
    <Labeled label={t("access.depth")}>
      {(id) => (
        <div
          onBlur={(e) => {
            // Из числа в единицу: ещё вводят одно значение
            if (!e.currentTarget.contains(e.relatedTarget)) save();
          }}
        >
          <div className="acc-pwd role-depth">
            <input
              id={id}
              type="text"
              inputMode="numeric"
              autoComplete="off"
              aria-describedby={`${id}-hint`}
              aria-invalid={next === null}
              className={next === null ? "bad" : undefined}
              value={typed ?? now ?? ""}
              disabled={disabled}
              onChange={(e) => {
                setTyped(e.target.value);
                onBad?.(read(e.target.value, unit) === null);
              }}
              onKeyDown={(e) => e.key === "Enter" && save()}
            />
            <select
              aria-label={t("access.role.depth.unit")}
              aria-describedby={`${id}-hint`}
              value={unit}
              disabled={disabled}
              onChange={(e) => {
                const to = e.target.value === "h" ? "h" : "d";
                setPicked(to);
                onBad?.(read(typed, to) === null);
              }}
            >
              <option value="h">{t("access.role.depth.unitH")}</option>
              <option value="d">{t("access.role.depth.unitD")}</option>
            </select>
          </div>
          <p id={`${id}-hint`} className={next === null ? "acc-hint role-hint acc-bad" : "acc-hint role-hint"}>
            {hint()}
          </p>
        </div>
      )}
    </Labeled>
  );
}
