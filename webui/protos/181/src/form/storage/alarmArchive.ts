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

/** Хоть один вид камеры объявил «Архив тревог»: столбец таблицы сервера. */
export const anyAlarmField = ({ kinds }: Pick<System, "kinds">) =>
  [...kinds.values()].some(
    (k) => k.implements?.includes("vms.camera/1") === true && ALARM in (asFields(k.schema).properties ?? {}),
  );
