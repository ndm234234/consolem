import type { RuleFireStepsItemState } from "../../../core/api/gen/contract.schemas";
import type { IconName } from "../../../ui/Icon";
import type { BranchKey } from "../model";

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
  list?: readonly Item[] | undefined;
  /** Список шагов этой ветки: «2.no.» */
  into?: string | undefined;
  /** Окно, которое открывает подпись ветки: шаг, чей это исход, или режимы */
  row?: string | undefined;
  /** Ветку ещё не заполнили */
  bad?: boolean;
}
interface Common {
  /** Путь шага: «2.no.1». Есть только у шагов правила */
  path?: string | undefined;
  /** Номер пункта, как в списке: «3Б.2» */
  num?: string | undefined;
  /** «изменено», «не выполнится» */
  tag?: string | undefined;
  look?: string | undefined;
  /** Строка списка, которую открывает узел; когда схему правят — его окно */
  row?: string | undefined;
  /** Правило, которое запускает этот шаг */
  runs?: string | undefined;
  exits?: readonly Exit[] | undefined;
  lines?: readonly Line[] | undefined;
  /** Устойчивый идентификатор шага (для привязки стрелки продолжения/возврата) */
  stepId?: string | undefined;
  /** Дополнительные идентификаторы цели стрелки (например, "start" на первом шаге сценария) */
  extraTargetIds?: readonly string[] | undefined;
  /** Идентификатор более раннего шага, чью сессию продолжает или к которому возвращает этот шаг */
  resumeTo?: string | undefined;
  /** Подпись целевого шага для подсказки на стрелке */
  resumeLabel?: string | undefined;
  /** Вид связи с более ранним шагом: продолжить сессию (пунктир) или вернуться к шагу (сплошная) */
  linkKind?: SchemeLinkKind | undefined;
}
export type SchemeLinkKind = "resume" | "return";
export interface Node extends Common {
  icon: IconName;
  /** Итог шага запуска: вместо значка */
  state?: { look: RuleFireStepsItemState; label: string } | undefined;
  text: string;
  /** Шагов ещё нет: узел стоит на месте этого списка */
  into?: string;
  /** Пустой узел: щелчок по нему открывает список, из которого выбирают недостающее */
  fill?: Fill | undefined;
}
/** Рамка: события или условия (set), шаги правила, повтор, уровни эскалации, запущенное правило (list). */
export interface Box extends Common {
  icon: IconName;
  head: string;
  /** Часть правила: у «Если», «При условии» и «То» рамки разных цветов */
  part?: "if" | "cond" | "then";
  set?: readonly Node[];
  list?: readonly Item[];
  foot?: readonly Exit[];
  /** Список шагов в рамке: «1.steps.» */
  into?: string | undefined;
  /** Что в рамку добавляют кнопкой */
  add?: Added | undefined;
  /** Предупреждение, а не ошибка: повтор без выхода */
  note?: string | undefined;
}
export type Added = "event" | "cond" | "step";
export type Fill = Exclude<Added, "cond">;
/** Кнопка на линии: условий у правила ещё нет */
export interface Plus {
  plus: Added;
}
/** «Прервать выполнение»: дальше правило не идёт. */
export interface Jump {
  icon: IconName;
  jump: string;
  path?: string | undefined;
  num?: string | undefined;
  tag?: string | undefined;
}
export type Item = Node | Box | Jump | Plus;

export type Letter = Exclude<BranchKey, "steps">;
const LETTERS: ReadonlySet<string> = new Set<Letter>([
  "yes",
  "no",
  "ok",
  "rejected",
  "stagnation",
  "failed",
  "onExhausted",
  "onMaxReturns",
]);
const hasLetter = (key: string): key is Letter => LETTERS.has(key);
/** Номер шага по его пути у сервера: «2.no.1» → «3Б.2», «1.steps.0.rejected.0» → «2.1б.1» */
export function stepNumber(path: string, letter: (b: Letter) => string): string {
  let out = "";
  for (const part of path.split(".")) {
    if (/^\d+$/.test(part)) out += String(Number(part) + 1);
    else if (part === "steps") out += ".";
    else if (hasLetter(part)) out += `${letter(part)}.`;
    else return "";
  }
  return out;
}
