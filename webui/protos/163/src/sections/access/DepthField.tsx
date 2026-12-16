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
}
/** Глубина архива: число и единица. Одна смена единицы хранимое значение не меняет. */
export function DepthField({ hours, disabled, onChange }: Props) {
  const t = useT();
  const [typed, setTyped] = useState<string | null>(null);
  const [picked, setPicked] = useState<DepthUnit | null>(null);
  const unit = picked ?? depthUnit(hours);
  const now = depthIn(hours, unit);
  // Значение не целое в этой единице, а нового не ввели: пустое поле — не «без ограничения»
  const kept = now === null && !typed?.trim();
  const next = typed === null || kept ? hours : depthHours(typed, unit);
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
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && save()}
            />
            <select
              aria-label={t("access.role.depth.unit")}
              value={unit}
              disabled={disabled}
              onChange={(e) => setPicked(e.target.value === "h" ? "h" : "d")}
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
