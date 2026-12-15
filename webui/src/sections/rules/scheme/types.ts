import type { RuleFireStepsItemState } from "../../../core/api/gen/contract.schemas";
import type { IconName } from "../../../ui/Icon";

/** Значок итога шага запуска */
export const STATE_ICON: Readonly<Record<RuleFireStepsItemState, IconName>> = {
  waiting: "clock",
  ok: "check",
  fail: "x",
  skip: "minus",
  would: "eye",
};

/** Строка под узлом: причина, время, «Ждать 5 мин…». */
export interface Line {
  text: string;
  bad?: boolean;
}
/** Выход из узла: подпись ветки и то, что в ней. Пустая ветка — словами. */
export interface Exit {
  label: string;
  look?: "skip" | "fail";
  text?: string;
  list?: readonly Item[];
}
interface Common {
  /** Номер пункта, как в списке: «3Б.2» */
  num?: string | undefined;
  /** «изменено», «не выполнится» */
  tag?: string | undefined;
  look?: string | undefined;
  /** Строка списка, которую открывает узел */
  row?: string | undefined;
  /** Правило, которое запускает этот шаг */
  runs?: string | undefined;
  exits?: readonly Exit[] | undefined;
}
export interface Node extends Common {
  icon: IconName;
  /** Итог шага запуска: вместо значка */
  state?: { look: RuleFireStepsItemState; label: string } | undefined;
  text: string;
  lines?: readonly Line[] | undefined;
}
/** Рамка: несколько событий или условий сразу (set), уровни эскалации, запущенное правило (list). */
export interface Box extends Common {
  icon: IconName;
  head: string;
  set?: readonly Node[];
  list?: readonly Item[];
  foot?: readonly { label: string; text: string }[];
}
/** «Прервать выполнение»: дальше правило не идёт. */
export interface Jump {
  icon: IconName;
  jump: string;
  num?: string | undefined;
  tag?: string | undefined;
}
export type Item = Node | Box | Jump;

/** Номер шага по его пути у сервера: «2.no.1» → «3Б.2». У веток сценария задачи букв нет — нет и номера. */
export function stepNumber(path: string, letter: (b: "yes" | "no") => string): string {
  let out = "";
  for (const part of path.split(".")) {
    if (/^\d+$/.test(part)) out += String(Number(part) + 1);
    else if (part === "yes" || part === "no") out += `${letter(part)}.`;
    else return "";
  }
  return out;
}
