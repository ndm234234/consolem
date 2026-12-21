import type { ReactNode } from "react";
import { FormattedMessage } from "react-intl";
import type { ProblemError, Unit } from "../core/api/gen/contract.schemas";
import { pointerPath } from "../core/draft/draft";
import { useT } from "../core/i18n/I18n";
import { useText } from "../core/i18n/useText";
import { useSystem } from "../core/kinds/SystemProvider";
import { useFieldError } from "../form/errorText";
import { cardFor } from "./cardFor";
import { CARDS } from "./cards";
import { useFieldName } from "./useRowText";

/** Сервер не принял поле объекта. */
export interface FieldRefusal {
  unit: Unit;
  error: ProblemError;
}
/** Отказ сервера по правке; reason — поля сервер не назвал. */
export type Refusal = FieldRefusal | { unit: Unit; reason: string };
interface Props {
  list: readonly Refusal[];
  /** Чей это план: его объект по имени не называем. Нет — план всех правок */
  uid: string | undefined;
  onGo: (refusal: FieldRefusal) => void;
}
/** Почему сервер не принял план: каждый отказ — строка, щелчок по ней ведёт к полю. */
export function Refusals({ list, uid, onGo }: Props) {
  const t = useT();
  const text = useText();
  const system = useSystem();
  const fieldName = useFieldName();
  const errorText = useFieldError();
  const wordsOf = ({ unit, error }: FieldRefusal) => {
    const own = cardFor(system, unit, CARDS)?.planError?.(unit, error, { t, text, system });
    const field = own?.field ?? fieldName(unit, pointerPath(error.field ?? ""));
    const why = own?.why ?? errorText(error);
    return { where: unit.uid === uid ? field : t("plan.inner", { name: unit.name, field }), why };
  };
  const n = list.filter((x) => "error" in x).length;
  return (
    <div className="nt err plan-refused" role="alert">
      {n > 0 ? t("plan.refused", { n }) : t("plan.notSaved", { n: list.length })}
      <ul>
        {list.map((refusal, i) => {
          const field = "error" in refusal ? refusal : null;
          return (
            <li key={`${refusal.unit.uid}${field?.error.field ?? ""} ${i}`}>
              {field ? (
                <button type="button" className="lk" onClick={() => onGo(field)}>
                  <FormattedMessage
                    id="plan.refusedAt"
                    values={{ ...wordsOf(field), b: (x: ReactNode) => <b>{x}</b> }}
                  />
                </button>
              ) : (
                "reason" in refusal && t("plan.failed", { name: refusal.unit.name, reason: refusal.reason })
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
