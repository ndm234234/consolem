import { useMemo } from "react";
import { useT } from "../../../core/i18n/I18n";
import { useText } from "../../../core/i18n/useText";
import { useSystem } from "../../../core/kinds/SystemProvider";
import type { EventOption } from "../catalog";
import { useUnitsOf } from "../useUnitsOf";
import type { RuleWords } from "../words";
import { useTemplates } from "./useTemplates";
import { GroupedSelect } from "./GroupedSelect";

interface Props {
  label: string;
  value: string;
  unknown: string;
  /** Пустой первый пункт: «Добавить событие…» */
  first?: string;
  words: RuleWords;
  onPick: (o: EventOption) => void;
}
// Имена объектов для поиска события: сколько читаем
const NAMES = 500;
// Слова, по которым событие ищут, хотя их нет в имени: прежнее имя из Axxon One. Ключ — начало кода события
const ALIAS: Readonly<Record<string, readonly ("replication" | "pos" | "till" | "receipt" | "storage")[]>> = {
  replication: ["replication"],
  // Событие кассы: объекты источников событий не в дереве, имя объекта его не находит (1d11cd74)
  text: ["pos", "till", "receipt"],
  // События тома («Архив: ошибка тома»): том — часть хранилища (68cef2e5)
  volume: ["storage"],
};
/**
 * Вид события. Поиск в списке находит событие по значениям его полей, по виду объекта («реле») и по именам
 * объектов этого вида («POS»). Имена камер не берём: имя камеры нашло бы все события камер.
 */
/** Слова поиска события: значения полей, вид объекта и имена объектов (find), прежние имена (alias). */
export function useEventFind(words: RuleWords) {
  const t = useT();
  const text = useText();
  const { kinds } = useSystem();
  const own = useMemo(
    () => [...new Set(words.events.flatMap((o) => o.kinds))].filter((k) => words.noun([k]) !== "camera").sort(),
    [words],
  );
  const { units } = useUnitsOf(own.length ? { kinds: own, limit: NAMES } : null);
  const names = useMemo(() => {
    const out = new Map<string, string[]>();
    for (const u of units) out.set(u.kind, [...(out.get(u.kind) ?? []), u.name]);
    return out;
  }, [units]);
  const findOf = (o: EventOption) => {
    const mine = o.kinds.filter((k) => own.includes(k));
    const said = mine.flatMap((k) => [text(kinds.get(k)?.label), ...(names.get(k) ?? [])]);
    return [...new Set([words.fields.find(o), ...said].filter((w) => w.length > 1))].join("|");
  };
  // Шаблоны систем СКУД: названия и подписи их событий ищут как название (прототип 177)
  const templates = useTemplates();
  const aliasOf = (o: EventOption) => {
    const own = (ALIAS[o.event.id.split(".")[0] ?? ""] ?? []).map((w) => t(`rules.findAlias.${w}`));
    if (o.event.id !== "unit") return own.join("|");
    const said = [...templates.values()].flatMap((x) => [
      x.name,
      ...Object.values(x.eventNames),
      ...x.eventParams.map((q) => q.name),
    ]);
    return [...new Set([...own, ...t("rules.unit.findEvent").split("|"), ...said])].join("|");
  };
  return { findOf, aliasOf };
}
export function EventSelect({ words, onPick, ...rest }: Props) {
  const t = useT();
  const text = useText();
  const { findOf, aliasOf } = useEventFind(words);
  return (
    <GroupedSelect
      {...rest}
      options={words.events.map((o) => ({
        id: o.key,
        label: text(o.event.label),
        group: text(o.group),
        find: findOf(o),
        alias: aliasOf(o),
        // Проход: «есть значение «OPC DA сервер»» человек принял за сравнение текста
        ...(o.event.id === "unit" && { note: t("rules.unit.eventNote") }),
      }))}
      onChange={(key) => {
        const o = words.events.find((x) => x.key === key);
        if (o) onPick(o);
      }}
    />
  );
}
