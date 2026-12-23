import type { Kept } from "./view";

/** Состояние правки, к которому можно вернуться */
export type Moment = Pick<Kept, "content" | "base" | "restored" | "auto"> & {
  /** Имя объекта сценария: его меняет вместе с ходом только возврат прежней версии */
  objectName?: string;
};
export interface History {
  /** Страница правила */
  option: string;
  past: readonly Moment[];
  future: readonly Moment[];
  /** Последняя правка: место в правиле и время */
  last?: { place: string; at: number } | undefined;
}
const PAUSE = 1000;
const DEPTH = 100;

/** Имя объекта помнит только тот шаг, который его меняет: остальные шаги имя не трогают */
function tied({ objectName, ...rest }: Moment, other: Moment): Moment {
  return objectName === undefined || other.objectName === undefined ? rest : { ...rest, objectName };
}

const isPlain = (v: unknown) => v === undefined || v === null || typeof v !== "object";
/** Единственное значение, которое изменилось: «steps.0.params.text». Изменилось не одно — null. */
export function changedPlace(a: unknown, b: unknown, at = ""): string | null {
  if (isPlain(a) && isPlain(b)) return at;
  if (isPlain(a) || isPlain(b) || Array.isArray(a) !== Array.isArray(b)) return null;
  const was = new Map(Object.entries(a as object));
  const now = new Map(Object.entries(b as object));
  if (Array.isArray(a) && was.size !== now.size) return null;
  const changed = [...new Set([...was.keys(), ...now.keys()])].filter(
    (k) => JSON.stringify(was.get(k)) !== JSON.stringify(now.get(k)),
  );
  const [key] = changed;
  return changed.length === 1 && key !== undefined ? changedPlace(was.get(key), now.get(key), `${at}.${key}`) : null;
}

/** Новая правка. Буквы, набранные подряд в одном поле, — один шаг назад. */
export function record(h: History | null, option: string, was: Moment, now: Moment, at: number): History {
  const own = h?.option === option ? h : { option, past: [], future: [] };
  const place = changedPlace(was.content, now.content);
  const typing = place !== null && own.last?.place === place && at - own.last.at < PAUSE && own.past.length > 0;
  return {
    option,
    past: typing ? own.past : [...own.past, tied(was, now)].slice(-DEPTH),
    future: [],
    last: place === null ? undefined : { place, at },
  };
}
/** Шаг назад или вперёд: что показать и какой стала история. */
export function step(h: History, now: Moment, by: "undo" | "redo"): { moment: Moment; history: History } | null {
  const { option, past, future } = h;
  if (by === "undo") {
    const moment = past.at(-1);
    return moment
      ? { moment, history: { option, past: past.slice(0, -1), future: [tied(now, moment), ...future] } }
      : null;
  }
  const [moment, ...rest] = future;
  return moment ? { moment, history: { option, past: [...past, tied(now, moment)], future: rest } } : null;
}
