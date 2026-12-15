import { useId, useState, type ReactNode } from "react";
import { useT } from "../../../core/i18n/I18n";
import {
  CODE,
  LAUNCH_TYPES,
  launchFields,
  launchSchema,
  retyped,
  withOptions,
  withTitle,
  type LaunchField,
} from "../../../form/work/launch";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { IconButton } from "../parts";
import { LinesInput } from "./LinesInput";

interface EditorProps {
  /** paramsSchema */
  value: unknown;
  error?: string | undefined;
  empty: string;
  hint: string;
  /** undefined — полей нет */
  onChange: (value: unknown) => void;
}
/** Параметры нового задания: их заполняют в правиле. */
export function LaunchEditor({ value, error, empty, hint, onChange }: EditorProps) {
  const t = useT();
  // Строка остаётся собой, когда меняют код поля: новый код → код, с которым её добавили
  const [ids, setIds] = useState<Readonly<Record<string, string>>>({});
  const fields = launchFields(value);
  const set = (next: readonly LaunchField[]) => onChange(next.length ? launchSchema(value, next) : undefined);
  const add = () => {
    let n = fields.length + 1;
    const used = new Set([...fields.map((f) => f.code), ...Object.values(ids)]);
    while (used.has(`field_${n}`)) n += 1;
    const schema = { type: "string" };
    set([...fields, { code: `field_${n}`, title: "", type: "string", options: [], required: false, schema }]);
  };
  return (
    <>
      {error && (
        <div className="nt err" role="alert">
          {error}
        </div>
      )}
      {!fields.length && <p className="sub">{empty}</p>}
      {fields.map((f, i) => (
        <FieldRow
          key={ids[f.code] ?? f.code}
          n={i + 1}
          field={f}
          taken={(code) => fields.some((x, at) => at !== i && x.code === code)}
          onChange={(next) => {
            if (next.code !== f.code) setIds({ ...ids, [next.code]: ids[f.code] ?? f.code });
            set(fields.with(i, next));
          }}
          onRemove={() => set(fields.toSpliced(i, 1))}
        />
      ))}
      <div className="rl-foot">
        <Button small onClick={add}>
          <Icon name="plus" /> {t("work.launch.add")}
        </Button>
      </div>
      <p className="sub">{hint}</p>
    </>
  );
}

interface RowProps {
  n: number;
  field: LaunchField;
  taken: (code: string) => boolean;
  onChange: (field: LaunchField) => void;
  onRemove: () => void;
}
function FieldRow({ n, field: f, taken, onChange, onRemove }: RowProps) {
  const t = useT();
  const setSchema = (schema: LaunchField["schema"]) => onChange({ ...f, schema });
  return (
    <div className="rl-row wk-launch" role="group" aria-label={t("work.launch.n", { n })}>
      <div className="rl-n">{n}</div>
      <Labeled label={t("work.launch.title")}>
        {(id) => (
          <input
            id={id}
            type="text"
            value={f.title}
            placeholder={f.code}
            onChange={(e) => setSchema(withTitle(f.schema, e.target.value))}
          />
        )}
      </Labeled>
      <Code code={f.code} taken={taken} onChange={(code) => onChange({ ...f, code })} />
      <Labeled label={t("work.launch.type")}>
        {(id) => (
          <select
            id={id}
            value={f.type ?? ""}
            disabled={f.type === null}
            title={f.type === null ? t("work.launch.otherHint") : undefined}
            onChange={(e) => {
              const type = LAUNCH_TYPES.find((x) => x === e.target.value);
              if (type) setSchema(retyped(f.schema, type));
            }}
          >
            {f.type === null && <option value="">{t("work.launch.type.other")}</option>}
            {LAUNCH_TYPES.map((x) => (
              <option key={x} value={x}>
                {t(`work.launch.type.${x}`)}
              </option>
            ))}
          </select>
        )}
      </Labeled>
      {f.type === "choice" && (
        <Choices value={f.options} onChange={(options) => setSchema(withOptions(f.schema, options))} />
      )}
      <label className="wk-check">
        <input type="checkbox" checked={f.required} onChange={() => onChange({ ...f, required: !f.required })} />{" "}
        {t("work.launch.required")}
      </label>
      <span className="wk-gap" />
      <IconButton icon="x" label={t("work.launch.remove", { name: f.title || f.code })} onClick={onRemove} />
    </div>
  );
}
function Labeled({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="wk-cell">
      <label htmlFor={id}>{label}</label>
      {children(id)}
    </div>
  );
}

/** Код поля: по нему задание читает значение. */
function Code({ code, taken, onChange }: Pick<RowProps, "taken"> & { code: string; onChange: (code: string) => void }) {
  const t = useT();
  const id = useId();
  // Код, который в черновик не пошёл: пусто, занят или с другими знаками
  const [typed, setTyped] = useState<string | null>(null);
  const why = typed === null ? null : t(taken(typed) ? "work.launch.codeTaken" : "work.launch.codeBad", { code });
  return (
    <div className="wk-cell">
      <label htmlFor={id}>{t("work.launch.code")}</label>
      <input
        id={id}
        type="text"
        className={why ? "bad sf-bad" : undefined}
        aria-invalid={why !== null || undefined}
        aria-describedby={why ? `${id}e` : undefined}
        value={typed ?? code}
        onBlur={() => setTyped(null)}
        onChange={(e) => {
          const next = e.target.value;
          const fine = CODE.test(next) && !taken(next);
          setTyped(fine ? null : next);
          if (fine) onChange(next);
        }}
      />
      {why && (
        <div className="fld-err" id={`${id}e`} role="alert">
          {why}
        </div>
      )}
    </div>
  );
}

/** Значения списка. */
function Choices({ value, onChange }: { value: readonly string[]; onChange: (options: string[]) => void }) {
  const t = useT();
  return (
    <Labeled label={t("work.launch.options")}>
      {(id) => <LinesInput id={id} value={value} bad={!value.length} unique onChange={onChange} />}
    </Labeled>
  );
}
