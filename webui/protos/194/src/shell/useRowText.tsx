import { useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { Unit, UnitKind } from "../core/api/gen/contract.schemas";
import { PARENT, samePath, type Path, type PlanRow } from "../core/draft/draft";
import { useDrafts } from "../core/draft/drafts";
import { useT } from "../core/i18n/I18n";
import { useText } from "../core/i18n/useText";
import type { PlanLine } from "../core/kinds/card";
import { useSystem } from "../core/kinds/SystemProvider";
import { unitKey } from "../core/units/queries";
import { useNames } from "../form/RefField";
import { asFields, isNullable, namedField, refOf, solve, type FieldSchema } from "../form/schema";
import { useFieldText } from "../form/useFieldText";
import { draftValues } from "../form/useUnitSchema";
import { useValueText } from "../form/useValueText";
import { FoldersValue } from "../tree/FoldersValue";
import { PlaceValue } from "../tree/PlaceValue";
import { cardFor, planCardFor } from "./cardFor";
import { CARDS } from "./cards";

const ON_OFF: ReadonlySet<string> = new Set(["enabled", "ssl", "encrypted", "writeStopped"]);

/** Схема поля, подписи — словами карточки. */
function useSchemaAt() {
  const t = useT();
  const text = useText();
  const system = useSystem();
  const client = useQueryClient();
  const drafts = useDrafts((s) => s.drafts);
  // Параметры драйвера есть только в схеме объекта: карточка её уже прочитала
  const schemaAt = (kind: UnitKind | undefined, unit: Unit, path: Path): FieldSchema => {
    const own = kind?.schemaPerUnit
      ? client
          .getQueriesData<{ [key: string]: unknown }>({ queryKey: ["unit", unit.uid, "schema"] })
          .findLast(([, data]) => data)?.[1]
      : undefined;
    const common = fieldAt(solve(asFields(kind?.schema), draftValues(unit, drafts[unit.uid])), path);
    if (!own) return common;
    const { "x-ui-group": group, ...field } = fieldAt(asFields(own), path);
    // Поле открыл сам черновик: схема объекта его ещё прячет и слов не даёт
    if (field["x-hidden"] && !common["x-hidden"]) return common;
    return {
      ...common,
      ...field,
      ...(group && field["x-ui-tab"] && { "x-ui-group": group }),
    };
  };
  // Поле уже скрыто: его закрыла другая правка черновика или черновика больше нет. Слова у него прежние
  const withWords = (kind: UnitKind | undefined, path: Path, field: FieldSchema): FieldSchema => {
    if (field["x-label"] || path[0] !== "properties" || path.length !== 2) return field;
    return { ...field, ...namedField(asFields(kind?.schema), path[1] ?? "") };
  };
  return (unit: Unit, path: Path): FieldSchema => {
    const kind = system.kinds.get(unit.kind);
    const words = planCardFor(system, unit, CARDS)?.planText?.(path, kind, t, text);
    return {
      ...withWords(kind, path, schemaAt(kind, unit, path)),
      ...(words?.label && { "x-label": words.label }),
      ...(words?.values && { "x-enum-labels": words.values }),
    };
  };
}

/** Что правят: «Имя». */
export function useFieldName() {
  const t = useT();
  const system = useSystem();
  const text = useText();
  const { label } = useFieldText();
  const schemaAt = useSchemaAt();
  return (unit: Unit, path: Path) => {
    if (path[0] === "name") return t("card.name");
    if (path[0] === "folders") return t("plan.folders");
    if (samePath(path, PARENT)) return t("plan.place");
    const card = planCardFor(system, unit, CARDS);
    const named = path.length === 2 && card?.planNames?.[path[1] ?? ""];
    if (named) return t(named);
    const schema = schemaAt(unit, path);
    // Форма по схеме называет поле без раздела, как в старой; у некоторых ручных карточек план тоже без раздела
    const group = cardFor(system, unit, CARDS) && card?.planGroups !== false ? schema["x-ui-group"] : undefined;
    const name = label(path.at(-1) ?? "", schema);
    return group ? `${text(group)}: ${name}` : name;
  };
}

interface Line {
  row: PlanRow;
  /** Слова карточки; нет — слова схемы */
  own: PlanLine | undefined;
  /** Чужое значение — теми же словами */
  theirs?: string;
}
/** Что показать в плане объекта. Есть чужие правки — выбирают по свойствам, строки обычные. inSection — план раздела:
 * у него строка говорит об одном свойстве, и слова раздела остаются. */
export function usePlanLines() {
  const t = useT();
  const system = useSystem();
  const client = useQueryClient();
  const text = useText();
  return (unit: Unit, rows: readonly PlanRow[], inSection = false): Line[] => {
    // Родитель — из кэша: окно объекта его уже прочитало
    const parent = unit.parentId ? client.getQueryData<Unit>(unitKey(unit.parentId)) : undefined;
    const linesOf = (list: readonly PlanRow[]) =>
      planCardFor(system, unit, CARDS)?.planLines?.(
        unit,
        list,
        t,
        parent,
        (uid) => client.getQueryData<Unit>(unitKey(uid)),
        { text, system },
      );
    const lines = rows.some((r) => r.theirs) && !inSection ? undefined : linesOf(rows);
    const wordsOf = (all: typeof lines, { path }: PlanRow) =>
      all?.get(path.slice(1).join("/")) ?? all?.get(path[1] ?? "");
    return rows.flatMap((row): Line[] => {
      const words = wordsOf(lines, row);
      // Пустой список слов — об этой правке говорит другая строка
      if (!row.theirs) return (words ?? [undefined]).map((own) => ({ row, own }));
      // Выбирают одно значение: свойство, о котором говорят несколько строк, — словами схемы
      const [own, ...more] = words ?? [];
      const [there, ...rest] = wordsOf(linesOf([{ ...row, from: row.theirs.value }]), row) ?? [];
      return own && there && !more.length && !rest.length
        ? [{ row, own, theirs: there.from }]
        : [{ row, own: undefined }];
    });
  };
}

/** Значения строки плана словами. */
export function useRowValues(unit: Unit, row: PlanRow) {
  const system = useSystem();
  const valueText = useValueText();
  const fieldText = useFieldText();
  const schemaAt = useSchemaAt();
  const schema = schemaAt(unit, row.path);
  const required = schemaAt(unit, row.path.slice(0, -1)).required?.includes(row.path.at(-1) ?? "") ?? false;
  const t = useT();
  const card = planCardFor(system, unit, CARDS);
  // «Вкл» и «выкл» — у своей карточки; форма по схеме говорит «да» и «нет», как в старой
  const own = cardFor(system, unit, CARDS);
  const hand = own?.planYesNo ? null : own;
  const name = row.path[1] ?? "";
  // Поле внутри свойства: свои слова — по полному имени, иначе — слова свойства
  const inner = row.path.slice(1).join(".");
  const Value =
    row.path[0] === "folders" ? FoldersValue : samePath(row.path, PARENT) ? PlaceValue : card?.planValues?.[name];
  const words = card?.planWords?.[inner] ?? card?.planWords?.[name];
  const values = [row.from, row.to, row.theirs?.value];
  const names = useNames(
    refOf(schema) ? (values.flat().filter((v) => typeof v === "string" && v !== "") as string[]) : [],
  );
  const named = (v: unknown): unknown =>
    Array.isArray(v) ? v.map(named) : typeof v === "string" ? (names.get(v) ?? v) : v;
  const show = (got: unknown): ReactNode => {
    const raw = got ?? (row.path.length === 2 ? card?.planAbsent?.[name] : undefined);
    // Параметр драйвера, поле внутри свойства или необязательное число не заданы — действует умолчание, и поле показывает его
    const usual =
      row.path.length > 2 ||
      (schema["x-ui-group"] && schema["x-ui-tab"]) ||
      (typeof schema.default === "number" && !required && !isNullable(schema));
    // Выбор карточки без значения показывает первый вариант — и план тоже
    const first = hand && schema.enum && raw === undefined ? (schema.default ?? schema.enum[0]) : raw;
    // «Не задано» — тоже значение: умолчание сервер тогда не берёт
    if (got === null && row.path.length > 2 && isNullable(schema)) return t("common.notSet");
    const v = usual ? (raw ?? schema.default) : first;
    return Value ? (
      <Value unit={unit} value={v} {...(v === row.to && { was: { value: row.from } })} />
    ) : words ? (
      words(v, t)
    ) : typeof v === "boolean" && schema["x-enum-labels"]?.[String(v)] ? (
      fieldText.value(schema, String(v))
    ) : typeof v === "boolean" && hand && (ON_OFF.has(name) || hand.planOnOff) ? (
      t(v ? "plan.on" : "plan.off")
    ) : typeof v === "boolean" && hand && schema["x-ui-group"] ? (
      t(v ? "common.on" : "common.off")
    ) : (
      valueText(schema, named(v), unit.secrets?.[row.path.at(-1) ?? ""])
    );
  };
  // Список масок или туров: снаружи то же самое, изменилось внутри
  const inside = !Value && show(row.to) === show(row.from) && !schema.writeOnly;
  return { show, inside };
}

function fieldAt(schema: FieldSchema, path: Path): FieldSchema {
  return path.slice(1).reduce<FieldSchema>((s, key) => s.properties?.[key] ?? {}, schema);
}
