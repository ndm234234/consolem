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
/** Что вводят: текст и единица, от какого значения начали и какое отдали последним. */
interface Edit {
  typed: string | null;
  unit: DepthUnit;
  from: number;
  sent: number;
}
/**
 * Глубина архива: число и единица. Одна смена единицы хранимое значение не меняет. Значение уходит сразу, а не с уходом
 * из поля: окно после выбора единицы забирает фокус, и ухода поле не видит. Пока введено не число, стоит прежнее.
 */
export function DepthField({ hours, disabled, onChange, onBad }: Props) {
  const t = useT();
  const [edit, setEdit] = useState<Edit | null>(null);
  // Значение сменили не здесь: «Отменить», другая основа — введённое больше ни к чему
  const live = edit?.sent === hours ? edit : null;
  const typed = live?.typed ?? null;
  const from = live?.from ?? hours;
  const unit = live?.unit ?? depthUnit(hours);
  const now = depthIn(from, unit);
  // Значение не целое в этой единице, а нового не ввели: пустое поле — не «без ограничения»
  const keeps = (text: string | null, u: DepthUnit) => depthIn(from, u) === null && !text?.trim();
  const read = (text: string | null, u: DepthUnit) => (text === null || keeps(text, u) ? from : depthHours(text, u));
  const kept = keeps(typed, unit);
  const next = read(typed, unit);
  const put = (text: string | null, u: DepthUnit) => {
    const value = read(text, u);
    const sent = value ?? from;
    setEdit({ typed: text, unit: u, from, sent });
    onBad?.(value === null);
    if (sent !== hours) onChange(sent);
  };
  const settle = () => {
    if (next !== null) setEdit(null);
  };
  const hint = () => {
    if (next === null) return t("access.role.depth.bad");
    if (kept) return t("access.role.depth.keep", { now: depthText(from, t) });
    return t(next ? "access.role.depth.hint" : "access.role.depth.none");
  };
  return (
    <Labeled label={t("access.depth")}>
      {(id) => (
        <div
          onBlur={(e) => {
            // Из числа в единицу: ещё вводят одно значение
            if (!e.currentTarget.contains(e.relatedTarget)) settle();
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
                put(e.target.value, unit);
              }}
              onKeyDown={(e) => e.key === "Enter" && settle()}
            />
            <select
              aria-label={t("access.role.depth.unit")}
              aria-describedby={`${id}-hint`}
              value={unit}
              disabled={disabled}
              onChange={(e) => {
                put(typed, e.target.value === "h" ? "h" : "d");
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
