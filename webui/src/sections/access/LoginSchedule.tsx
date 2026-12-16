import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Labeled } from "./Controls";
import { useSchedules, type Login } from "./useSchedules";
import { useAccessReference, useLabel, useWords } from "./useWords";
import "./role.css";

interface Props {
  role: Login;
  disabled?: boolean;
  /** Пояснение под полем, когда система знает расписания только кодами */
  codeHint?: string;
  onChange: (patch: Login) => void;
}
const ANY = "any";
/** «Расписание входа»: расписания системы, а без них — коды справочника. Чего система не умеет, того поля нет. */
export function LoginSchedule({ role, disabled = false, codeHint, onChange }: Props) {
  const t = useT();
  const label = useLabel();
  const words = useWords();
  const problemText = useProblemText();
  const { feature } = useSystem();
  const { loginSchedules } = useAccessReference();
  const { on, list = [], error, isFetching, refetch } = useSchedules();
  if (!on && !feature("accessLoginSchedule")) return null;
  const { loginSchedule: code, scheduleId } = role;
  const picked = scheduleId ? `id:${scheduleId}` : on && !code ? ANY : `code:${code}`;
  const codes = on ? (code && !scheduleId ? [code] : []) : loginSchedules;
  // Встроенное «Всегда» — то же, что «В любое время»; расписание одного правила роли не предлагают
  const offered = list.filter((s) => s.id === scheduleId || (!s.owner && !(s.builtin && s.kind === "always")));
  const pick = (value: string) => {
    if (value === picked) return;
    if (value.startsWith("id:")) onChange({ scheduleId: value.slice(3), loginSchedule: 0 });
    else {
      const next = value === ANY ? 0 : Number(value.slice(5));
      onChange({ loginSchedule: next, ...((on || scheduleId) && { scheduleId: null }) });
    }
  };
  return (
    <Labeled label={t("access.loginSchedule")}>
      {(id) => (
        <>
          <select id={id} value={picked} disabled={disabled} onChange={(e) => pick(e.target.value)}>
            {on && <option value={ANY}>{t("access.schedule.0")}</option>}
            {codes.map((c) => (
              <option key={c} value={`code:${c}`}>
                {label("schedule", String(c))}
              </option>
            ))}
            {offered.map((s) => (
              <option key={s.id} value={`id:${s.id}`}>
                {s.name}
              </option>
            ))}
            {scheduleId && !offered.some((s) => s.id === scheduleId) && (
              <option value={picked}>{words.schedule?.(role)}</option>
            )}
          </select>
          {on && error ? (
            <p className="acc-hint role-hint acc-bad" role="status">
              {t("access.role.schedule.failed", { reason: problemText(error) })}{" "}
              <button type="button" className="lk lk-act" disabled={isFetching} onClick={() => void refetch()}>
                {t("common.retry")}
              </button>
            </p>
          ) : (
            <p className="acc-hint role-hint">
              {on && !list.length && isFetching
                ? t("access.role.schedule.reading")
                : (!on && codeHint) || t("access.role.schedule.hint")}
            </p>
          )}
        </>
      )}
    </Labeled>
  );
}
