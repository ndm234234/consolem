import type { Place } from "./link";

export interface Step {
  place: Place;
  /** Домен, который выбран в рельсе */
  domain: string | null;
  /** Прокрутка карточки, к которой вернёт «Назад» */
  scroll?: number;
  /** Имя места: подсказка «Назад» и «Недавние места» */
  title?: string;
}
export interface Trail {
  steps: Step[];
  pos: number;
}
const MAX = 100;

// Вкладка шагом не считается, но запоминается: «Назад» вернёт на неё
function sameStep(a: Place, b: Place): boolean {
  const key = ({ app, tree, node, slice, option, event, job, topic }: Place) =>
    JSON.stringify([app, tree, node, slice, option, event, job, topic]);
  return key(a) === key(b);
}

/** Переход. force — переход по ссылке: шаг всегда, даже если сменилась только вкладка. */
export function visit(trail: Trail, place: Place, force = false, domain: string | null = null): Trail {
  const current = trail.steps[trail.pos];
  if (current?.domain === domain && !force && sameStep(current.place, place)) {
    const steps = trail.steps.with(trail.pos, { ...current, place });
    return { steps, pos: trail.pos };
  }
  const steps = [...trail.steps.slice(0, trail.pos + 1), { place, domain }].slice(-MAX);
  return { steps, pos: steps.length - 1 };
}

/** Уточнить место: тот же шаг истории. */
export function settle(trail: Trail, place: Place): Trail {
  const step = trail.steps[trail.pos];
  return step ? { ...trail, steps: trail.steps.with(trail.pos, { ...step, place }) } : trail;
}

/** Дописать шаг: прокрутку или имя. */
export function amend(trail: Trail, pos: number, more: Pick<Step, "scroll" | "title">): Trail {
  const step = trail.steps[pos];
  return step ? { ...trail, steps: trail.steps.with(pos, { ...step, ...more }) } : trail;
}

/** Домена больше нет: в шагах вместо него — все домены. */
export function forget(trail: Trail, domain: string): Trail {
  return { ...trail, steps: trail.steps.map((s) => (s.domain === domain ? { ...s, domain: null } : s)) };
}

export function jump(trail: Trail, pos: number): Trail {
  return trail.steps[pos] ? { ...trail, pos } : trail;
}
