import { Held } from "../ui/Held";
import { useState, type ReactNode } from "react";
import type { ProblemError, Unit } from "../core/api/gen/contract.schemas";
import { same, shown, valueAt, type Path } from "../core/draft/draft";
import { covers, dropPaths, editUnit, useDrafts } from "../core/draft/drafts";
import { useT } from "../core/i18n/I18n";
import { isWritable } from "../core/kinds/abilities";
import { useFieldError } from "./errorText";
import { useFocusable } from "../ui/fieldFocus";
import { Field } from "./Field";
import { useFieldText } from "./useFieldText";
import { entries, isNullable, isReadOnly, widgetOf, type Entry, type FieldSchema } from "./schema";

const NO_ERRORS: readonly ProblemError[] = [];
interface Props {
  unit: Unit;
  schema: FieldSchema;
  fields: Entry[];
  /** Правки нет совсем: нет права или описания вида */
  locked: boolean;
}

/** Поля объекта: значение — с сервера, правка — в черновик. */
export function SchemaFields({ unit, schema, fields, locked }: Props) {
  return fields.map(([name, p]) => (
    <UnitField
      key={name}
      unit={unit}
      parent={schema}
      path={["properties", name]}
      schema={p}
      locked={locked}
      emptyIsUsual
    />
  ));
}

export function UnitField({
  unit,
  parent,
  path,
  schema,
  locked,
  label,
  described,
  hint,
  unitAfter,
  keepRange,
  defaults,
  absent,
  gone,
  fixed,
  emptyIsUsual,
}: {
  /** Пустое поле показывает значение по умолчанию из схемы, как параметры драйвера в старой */
  defaults?: boolean | undefined;
  /** Форма по схеме: на сервере само умолчание, число стёрли — правки нет. У карточки пустое поле проверяет она сама */
  emptyIsUsual?: boolean;
  /** Сколько знаков после точки показать у числа с сервера (пока его не правят), как в старой: 55.751800 */
  fixed?: number;
  /** Число вне пределов схемы в черновик не идёт: ошибка под полем, а правки этого поля в плане нет. «filled» — и пустое */
  keepRange?: boolean | "filled";
  /** Что действует, когда значения нет на сервере (по описанию профиля): его и показать */
  absent?: unknown;
  /** Варианты списка, которых сейчас нет: код и подпись с причиной */
  gone?: Readonly<Record<string, string>> | undefined;
  /** Подсказка под полем */
  hint?: ReactNode;
  /** Единица — справа от поля */
  unitAfter?: boolean;
  label?: string | undefined;
  described?: boolean | undefined;
  unit: Unit;
  parent: FieldSchema;
  path: Path;
  schema: FieldSchema;
  locked: boolean;
}) {
  const t = useT();
  const fieldText = useFieldText();
  const errorText = useFieldError();
  const draft = useDrafts((s) => s.drafts[unit.uid]);
  const errors = useDrafts((s) => s.errors[unit.uid]) ?? NO_ERRORS;
  // Введённое, которое в черновик не пошло: число вне пределов или пусто
  const [held, setHeld] = useState<{ v: number | undefined } | null>(null);
  const focus = useFocusable(unit.uid, path);
  const name = path.at(-1) ?? "";
  const top = path[0] === "name" ? "name" : (path[1] ?? "");
  // Вложенный объект — своя группа: без заголовка «min» и «max» ничего не значат
  if (widgetOf(schema) === "group")
    return (
      <fieldset className="sf-wide" style={{ border: 0, padding: 0, margin: "0 0 12px", minWidth: 0 }}>
        <legend className="sub">{fieldText.label(name, schema)}</legend>
        <div className="g">
          <GroupFields unit={unit} path={path} schema={schema} locked={locked} />
        </div>
      </fieldset>
    );
  const error = errors.find((e) => covers(e, path));
  const origin = unit.inherited?.[top];
  const bound = schema["x-bound-to"];
  const now = shown(unit, draft, path);
  // Сервер могли сменить в этом же черновике: «Обзор…» покажет папки нового
  const server = shown(unit, draft, ["properties", "serverId"]);
  const value =
    fixed !== undefined && typeof now === "number" && same(now, valueAt(unit, path)) && !held
      ? now.toFixed(fixed)
      : now;
  const required = parent.required?.includes(name) ?? false;
  // Число без значения — действует умолчание. У обязательного — нет: сервер ждёт само число
  const usualNumber = typeof schema.default === "number" && !required;
  // Текст без значения остаётся пустым: умолчание вернулось бы в поле, которое стирают. Число, пока его стирают, поле держит само
  const byDefault =
    defaults || path.length > 2 || typeof schema.default === "boolean" || usualNumber || schema.enum !== undefined;
  return (
    <Field
      name={name}
      label={label}
      described={described}
      hint={
        held === null ? (
          hint
        ) : (
          <p className="sub dev-addr-warn" role="alert">
            <Held />
            {t("ips.range.err.limits", { min: schema.minimum ?? 0, max: schema.maximum ?? 100 })}
          </p>
        )
      }
      gone={gone}
      unitAfter={unitAfter}
      focus={focus}
      schema={schema}
      value={held ? held.v : value === undefined ? (absent ?? (byDefault ? schema.default : undefined)) : value}
      readOnly={locked || isReadOnly(schema) || !isWritable(unit, top)}
      required={required}
      error={error && t("field.error", { label: label ?? fieldText.label(name, schema), why: errorText(error) })}
      secretSet={unit.secrets?.[name] === true}
      changed={!same(now, valueAt(unit, path))}
      inherited={origin && t(`field.inherited.${origin.from}`)}
      resets={bound === undefined ? undefined : fieldText.label(bound, parent.properties?.[bound])}
      self={{
        uid: unit.uid,
        domainId: unit.domainId ?? null,
        serverId: typeof server === "string" && server ? server : undefined,
        parentId: unit.parentId,
      }}
      onChange={(next) => {
        const outside =
          typeof next === "number" &&
          ((schema.minimum !== undefined && next < schema.minimum) ||
            (schema.maximum !== undefined && next > schema.maximum) ||
            (schema.type === "integer" && !Number.isInteger(next)));
        const empty = keepRange === "filled" && (next === undefined || next === null);
        if (keepRange && (outside || empty)) {
          setHeld({ v: typeof next === "number" ? next : undefined });
          // Начало набора («15» от «150») уже в плане: уйти оно не должно
          dropPaths(unit.uid, [path]);
          return;
        }
        setHeld(null);
        // На сервере значения нет, вернули умолчание или стёрли набранное — правки нет
        const own = valueAt(unit, path);
        const back = own === undefined && (next === "" || (schema.default !== undefined && same(next, schema.default)));
        // И наоборот: на сервере само умолчание, число стёрли — действует то же
        const cleared = emptyIsUsual && usualNumber && !isNullable(schema) && (next === undefined || next === null);
        if (cleared && same(own, schema.default)) {
          editUnit(unit, path, own);
          return;
        }
        editUnit(unit, path, back ? own : next);
      }}
    />
  );
}

/** Поля вложенного объекта. */
export function GroupFields({
  unit,
  path,
  schema,
  locked,
}: {
  unit: Unit;
  path: Path;
  schema: FieldSchema;
  locked: boolean;
}) {
  // Порядок — как в схеме: «от» стоит раньше «до»
  const order = Object.keys(schema.properties ?? {});
  const fields = entries(schema).sort(([a], [b]) => order.indexOf(a) - order.indexOf(b));
  return fields.map(([key, p]) => (
    <UnitField
      key={key}
      unit={unit}
      parent={schema}
      path={[...path, key]}
      schema={p}
      locked={locked || schema.readOnly === true}
      emptyIsUsual
    />
  ));
}
