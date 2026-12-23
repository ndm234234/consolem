import { useId, type ReactNode } from "react";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { secretFields } from "../../core/secret";
import { Button } from "../../ui/Button";
import { WizWindow } from "../../ui/WizWindow";
import { closeObject, editObject, type ObjectDraft } from "./wizard";

interface KindGroup {
  id: string;
  label: string;
  kinds: readonly { kind: string; label: string; about: string }[];
}
interface Props {
  title: string;
  draft: ObjectDraft;
  groups: readonly KindGroup[];
  /** С чего начинаются параметры вида */
  valuesOf: (kind: string) => Record<string, unknown>;
  busy: boolean;
  /** «Добавить» неактивна; строка — почему */
  blocked?: boolean | string;
  onAdd: () => void;
  onCancel: () => void;
  /** Шаг «Куда и параметры» */
  children: ReactNode;
}
/** Окно мастера объекта: сперва вид, потом место и параметры. */
export function ObjectWindow(props: Props) {
  const { title, draft, groups, valuesOf, busy, blocked = false, onAdd, onCancel, children } = props;
  const t = useT();
  const { kind, step } = draft;
  const label = groups.flatMap((g) => g.kinds).find((k) => k.kind === kind)?.label;
  const last = step === "where";
  return (
    <WizWindow
      title={title}
      steps={[
        { id: "what", label: t("svc.step.what"), reach: true },
        { id: "where", label: t("svc.step.where"), reach: kind !== "" },
      ]}
      current={step}
      onStep={(id) => editObject({ step: id === "where" ? "where" : "what" })}
      className={last ? "wz-m" : "wz-l"}
      closeLabel={t("det.wz.close")}
      onClose={closeObject}
      foot={
        <>
          <Button onClick={onCancel}>{t("common.cancel")}</Button>
          <span className="tfoot-gap" />
          <div id="wizFoot">{label ?? t("svc.pick")}</div>
          {last && <Button onClick={() => editObject({ step: "what" })}>{t("add.back")}</Button>}
          <Button
            id="wn"
            primary
            busy={busy}
            disabled={!kind || (last && blocked !== false)}
            title={last && typeof blocked === "string" ? blocked : undefined}
            onClick={() => (last ? onAdd() : editObject({ step: "where" }))}
          >
            {t(last ? "svc.add" : "add.next")}
          </Button>
        </>
      }
    >
      {last ? children : <KindPick groups={groups} kind={kind} valuesOf={valuesOf} />}
    </WizWindow>
  );
}

function KindPick({ groups, kind, valuesOf }: Pick<Props, "groups" | "valuesOf"> & { kind: string }) {
  const t = useT();
  const { kinds } = useSystem();
  return (
    <>
      <div className="wsec">{t("svc.kindTitle")}</div>
      {groups.map((g) => (
        <div key={g.id} style={{ marginBlockEnd: 10 }}>
          <b style={{ fontSize: 12, color: "var(--mu)" }}>{g.label}</b>
          <div className="g" style={{ marginBlockStart: 6 }}>
            {g.kinds.map((k) => (
              <button
                key={k.kind}
                type="button"
                className={k.kind === kind ? "chc on" : "chc"}
                aria-pressed={k.kind === kind}
                onClick={() => {
                  if (k.kind === kind) return;
                  const writeOnly = secretFields(kinds.get(k.kind)?.schema);
                  editObject({ kind: k.kind, name: null, values: valuesOf(k.kind), writeOnly, lost: false });
                }}
              >
                <b>{k.label}</b>
                <small>{k.about}</small>
              </button>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}

interface LineProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
}
export function TextLine({ label, value, onChange }: LineProps) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id}>{label}</label>
      <input id={id} type="text" value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}
