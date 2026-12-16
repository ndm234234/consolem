import type { useT } from "../../core/i18n/I18n";
import type { AccessRole, Catalog } from "./model";

/** Слова для плана: подписи ролей, уровней, папок. */
export interface Words {
  t: ReturnType<typeof useT>;
  date: (date: string) => string;
  cls: (cls: string) => string;
  level: (cls: string, level: string | null) => string;
  /** Имя папки или объекта */
  place: (key: string) => string;
  /** То же, когда дерева рядом нет: одинаковые имена разных доменов — с доменом */
  placeOf: (key: string) => string;
  /** Права роли одной строкой */
  rights: (role: AccessRole) => string;
  /** Расписание входа роли; inline — посреди фразы. Нет — расписания входа система не ведёт */
  schedule?: ((role: Pick<AccessRole, "loginSchedule" | "scheduleId">, inline?: boolean) => string) | undefined;
  /** Расписание синхронизации каталога */
  sync?: (schedule: Catalog["schedule"]) => string;
  /** Вход и экспорт может подтверждать другая роль */
  supervised?: boolean;
  /** Права роли по умолчанию, которые что-то дают: «Камеры — Просмотр» */
  defaults?: (role: AccessRole) => readonly string[];
  /** Подпись кода: функции, уровня, ограничения */
  label: (key: string, code: string) => string;
}
export interface PlanLine {
  text: string;
  /** То же, но объекты названы все: text называет первые */
  full?: string;
  /** Текст записи истории, если он длиннее text */
  history?: string;
  roleIds: string[];
  userId?: string;
  groupId?: string;
  /** Короткие записи в историю людей, которых задела общая строка */
  people?: { ids: string[]; text: string }[];
}

export const someOf = (names: readonly string[], w: Words, max = 3) =>
  names.length > max
    ? w.t("access.andMore", { list: names.slice(0, max).join(", "), n: names.length - max })
    : names.join(", ");
export const until = (date: string | null | undefined, w: Words) =>
  date ? w.t("access.until", { date: w.date(date) }) : w.t("access.forever");
