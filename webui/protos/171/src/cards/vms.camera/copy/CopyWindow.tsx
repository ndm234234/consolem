import type { ReactNode } from "react";
import { useT } from "../../../core/i18n/I18n";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { Icon } from "../../../ui/Icon";
import { StepTitle } from "../../../form/StepTitle";

interface WindowProps {
  title: string;
  /** Колонка детекторов есть */
  three?: boolean;
  /** Сколько отмечено: что копировать и кому */
  what: number;
  whom: number;
  busy?: boolean;
  /** Консоль читает настройки детекторов для плана: окно ждёт */
  reading?: boolean;
  warn?: string;
  onPlan: () => void;
  onClose: () => void;
  children: ReactNode;
}
/** Окно «Применить к другим». */
export function CopyWindow({
  title,
  three = false,
  what,
  whom,
  busy = false,
  reading = false,
  warn,
  onPlan,
  onClose,
  children,
}: WindowProps) {
  const t = useT();
  return (
    <Dialog
      className="bbox-wide bbox-copy"
      title={title}
      onClose={onClose}
      foot={
        <>
          <Button onClick={onClose}>{t("common.cancel")}</Button>
          {warn && (
            <span className="cp-foot-note">
              <Icon name="triangle-alert" /> {warn}
            </span>
          )}
          <span className="tfoot-gap" />
          <Button
            primary
            busy={busy}
            disabled={!whom || !what}
            title={what ? undefined : t("copy.pickWhat")}
            onClick={onPlan}
          >
            {t("card.showPlan", { n: whom })}
          </Button>
        </>
      }
    >
      {reading && (
        <p className="sub" role="status">
          {t("copy.det.reading")}
        </p>
      )}
      <div className={three ? "cp-wrap cp-3" : "cp-wrap"} inert={reading}>
        {children}
      </div>
    </Dialog>
  );
}

export interface CopyGroup<Id extends string = string> {
  id: Id;
  label: string;
  text: string;
  /** Кому годится */
  tag?: string | undefined;
  /** Копировать нечего */
  off?: boolean;
}
interface GroupsProps<Id extends string> {
  groups: readonly CopyGroup<Id>[];
  note: string;
  value: ReadonlySet<Id>;
  onChange: (next: ReadonlySet<Id>) => void;
}
/** «Что копировать». */
export function CopyGroups<Id extends string>({ groups, note, value, onChange }: GroupsProps<Id>) {
  const t = useT();
  return (
    <section className="cp-col">
      <StepTitle n={1}>{t("copy.what")}</StepTitle>
      <div className="cp-scroll">
        {groups.map(({ id, label, text, tag, off = false }) => (
          <label key={id} className={off ? "cp-group off" : "cp-group"} title={text}>
            <input
              type="checkbox"
              checked={value.has(id)}
              disabled={off}
              onChange={(e) => {
                const next = new Set(value);
                if (e.target.checked) next.add(id);
                else next.delete(id);
                onChange(next);
              }}
            />
            <span>
              <b>{label}</b>
              {tag && <span className="bk-hint-inline"> {tag}</span>}
              <small>{text}</small>
            </span>
          </label>
        ))}
      </div>
      <p className="sub cp-src">{note}</p>
    </section>
  );
}
