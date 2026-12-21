import type { Unit } from "../../core/api/gen/contract.schemas";
import { isWritable } from "../../core/kinds/abilities";
import type { System } from "../../core/kinds/system";
import { asFields } from "../schema";
import type { Row } from "./recording";

export const ALARM = "alarmArchiveId";

/** Вид камеры объявил «Архив тревог»: нет поля — нет выбора ни в карточке, ни в таблице. */
export const hasAlarmField = ({ kinds }: Pick<System, "kinds">, kind: string) =>
  ALARM in (asFields(kinds.get(kind)?.schema).properties ?? {});

/** Архивы, из которых выбирают архив тревог: свои архивы камеры. Общий на весь сервер архив камера не выбирает. */
export const alarmChoices = (rows: readonly Row[]): string[] => [
  ...new Set(rows.filter((r) => !r.readOnly && r.archiveId !== "").map((r) => r.archiveId)),
];

/** Выбор указывает на архив, которого у камеры больше нет: сервер такой выбор отвергнет. */
export const staleAlarm = (current: unknown, rows: readonly Row[]) =>
  typeof current === "string" && current !== "" && !alarmChoices(rows).includes(current);

/**
 * Правка «Архива тревог» вслед за сменой архивов камеры; null — править нечего. Архив убрали — выбор на нём снимается.
 * Архив вернули — возвращается и сохранённый выбор: снимал его не человек. Поле закрыто — выбор снимает сам сервер.
 */
export function alarmAfter(
  unit: Pick<Unit, "properties" | "writable" | "denied">,
  props: Readonly<Record<string, unknown>>,
  before: readonly Row[],
  after: readonly Row[],
): { value: unknown } | null {
  if (!isWritable(unit, ALARM)) return null;
  if (staleAlarm(props[ALARM], after)) return { value: undefined };
  const saved = unit.properties[ALARM];
  return staleAlarm(saved, before) && !staleAlarm(saved, after) ? { value: saved } : null;
}

/** Хоть один вид камеры объявил «Архив тревог»: столбец таблицы сервера. */
export const anyAlarmField = ({ kinds }: Pick<System, "kinds">) =>
  [...kinds.values()].some(
    (k) => k.implements?.includes("vms.camera/1") === true && ALARM in (asFields(k.schema).properties ?? {}),
  );
