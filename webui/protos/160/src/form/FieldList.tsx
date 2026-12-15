import type { ReactNode } from "react";
import type { Unit } from "../core/api/gen/contract.schemas";
import { same, shown, valueAt, type Path } from "../core/draft/draft";
import { useDrafts } from "../core/draft/drafts";
import { useT } from "../core/i18n/I18n";
import { useNames } from "./RefField";
import { entries, isReadOnly, refOf, typeOf, widgetOf, type Entry, type FieldSchema } from "./schema";
import { UnitField } from "./SchemaFields";
import { NameField } from "./NameField";
import { useFieldText } from "./useFieldText";
import { useValueText } from "./useValueText";

export interface Row {
  id: string;
  label: string;
  value: ReactNode;
  changed?: boolean;
}

/** Значения текстом: подпись и значение. */
export function FieldList({ rows, empty = "—" }: { rows: Row[]; empty?: string | undefined }) {
  const t = useT();
  return (
    <dl className="cs-dl">
      {rows.map(({ id, label, value, changed }) => (
        <div key={id}>
          <dt>{label}</dt>
          <dd>
            {value === "" || value === null || value === undefined || value === false ? (
              <span className="cs-empty">{empty}</span>
            ) : (
              value
            )}
            {changed && <span className="cs-chg">{t("sections.changed")}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Строка значения поля объекта: черновик поверх сервера. */
function useFieldRow(unit: Unit): (path: Path, schema: FieldSchema, label?: string) => Row {
  const t = useT();
  const fieldText = useFieldText();
  const valueText = useValueText();
  const draft = useDrafts((s) => s.drafts[unit.uid]);
  return (path, schema, label) => {
    const name = path.at(-1) ?? "";
    const value = shown(unit, draft, path);
    const changed = !same(value, valueAt(unit, path));
    const shownText =
      schema.writeOnly && !value && unit.secrets?.[name] !== true
        ? ""
        : valueText(schema, value ?? schema.default, true);
    const refs = refOf(schema)
      ? Array.isArray(value)
        ? value.map(String)
        : typeof value === "string"
          ? [value]
          : []
      : null;
    return {
      id: path.join("/"),
      label: label ?? fieldText.label(name, schema),
      value: refs ? (
        <Names uids={refs} />
      ) : typeOf(schema) === "boolean" ? (
        t((value ?? schema.default) === true ? "common.on" : "common.off")
      ) : shownText === "—" ? (
        ""
      ) : (
        shownText
      ),
      changed,
    };
  };
}

function Names({ uids }: { uids: string[] }) {
  const names = useNames(uids);
  if (!uids.length) return <span className="cs-empty">—</span>;
  return uids.map((uid) => names.get(uid) ?? uid).join(", ");
}

/** Поля раздела: текстом или полями правки. Имя объекта — поле «name». */
export function FieldsBody({
  unit,
  schema,
  fields,
  editing,
  locked = false,
  labels,
  plain = false,
  described = false,
  empty,
  top,
  defaults,
}: {
  /** Пустое поле в правке показывает значение по умолчанию из схемы */
  defaults?: boolean | undefined;
  unit: Unit;
  schema: FieldSchema;
  fields: Entry[];
  editing: boolean;
  locked?: boolean;
  /** Подписи вместо подписей схемы */
  labels?: Readonly<Record<string, string>> | undefined;
  /** Обычная сетка полей, без строк-переключателей */
  plain?: boolean;
  /** С описаниями из схемы */
  described?: boolean;
  /** Что написать вместо пустого значения */
  empty?: string | undefined;
  /** Отступ полей сверху */
  top?: number;
}) {
  const t = useT();
  const row = useFieldRow(unit);
  const fieldText = useFieldText();
  // Вложенный объект — строка на каждое поле
  const rowsOf = (path: Path, p: FieldSchema, label = fieldText.label(path.at(-1) ?? "", p)): Row[] =>
    widgetOf(p) === "group"
      ? entries(p).flatMap(([key, x]) => rowsOf([...path, key], x, `${label} · ${fieldText.label(key, x)}`))
      : [row(path, p, label)];
  if (!editing)
    return (
      <FieldList
        empty={empty}
        rows={fields.flatMap(([name, p]) =>
          name === NAME ? row([NAME], p, t("card.name")) : rowsOf(["properties", name], p, labels?.[name]),
        )}
      />
    );
  const field = ([name, p]: Entry) =>
    name === NAME ? (
      <NameField key={name} unit={unit} />
    ) : (
      <UnitField
        key={name}
        unit={unit}
        parent={schema}
        path={["properties", name]}
        schema={p}
        locked={locked}
        label={labels?.[name]}
        described={described}
        defaults={defaults}
      />
    );
  // Переключатели подряд — столбиком: стоят на одной вертикали
  const isSwitch = ([, p]: Entry) => widgetOf(p) === "switch" && !isReadOnly(p);
  const runs: Entry[][] = [];
  for (const entry of fields) {
    const last = runs.at(-1);
    if (last?.[0] && isSwitch(last[0]) && isSwitch(entry)) last.push(entry);
    else runs.push([entry]);
  }
  return (
    <div className={plain ? "g" : "g g-form"} style={top ? { marginBlockStart: top } : undefined}>
      {runs.map((run) => {
        const cells = run.map(field);
        return run.length > 1 && !plain ? (
          <div key={run[0]?.[0]} className="sw-grp">
            {cells}
          </div>
        ) : (
          cells
        );
      })}
    </div>
  );
}
const NAME = "name";

/** Поля схемы по именам, в этом порядке; чего в схеме нет или что скрыто — пропущено. */
export function pick(schema: FieldSchema, names: readonly string[]): Entry[] {
  return names.flatMap((name): Entry[] => {
    if (name === NAME) return [[NAME, { type: "string" }]];
    const p = schema.properties?.[name];
    return p && !p["x-hidden"] ? [[name, p]] : [];
  });
}
export const pathsOf = (fields: Entry[]): Path[] =>
  fields.map(([name]) => (name === NAME ? [NAME] : ["properties", name]));
