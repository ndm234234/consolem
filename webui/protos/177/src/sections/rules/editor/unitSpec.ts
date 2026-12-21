import { isRecord } from "../../../core/draft/draft";
import type { useT } from "../../../core/i18n/I18n";

/** Параметр команды или события единицы СКУД, как его описывает профиль vms.acs/1 (1.5). */
export interface Param {
  key: string;
  name: string;
  type: "string" | "number";
  options?: string[];
  min?: number;
  max?: number;
  required?: boolean;
}
export interface Command {
  id: string;
  params: Param[];
}
/** Шаблон единицы из unitOptions системы СКУД. */
export interface Template {
  model: string;
  name: string;
  events: string[];
  /** Подписи событий по слову события: нет подписи — слово (vms.acs/1 1.6) */
  eventNames: Record<string, string>;
  eventParams: Param[];
  operations: string[];
  commands: Command[];
}

const str = (v: unknown) => (typeof v === "string" ? v : "");
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const strings = (v: unknown): string[] => list(v).filter((x): x is string => typeof x === "string");

const namesOf = (v: unknown): Record<string, string> =>
  isRecord(v)
    ? Object.fromEntries(Object.entries(v).flatMap(([k, x]) => (typeof x === "string" && x ? [[k, x]] : [])))
    : {};

function paramOf(v: unknown): Param | null {
  if (!isRecord(v) || !str(v["key"])) return null;
  const options = strings(v["options"]);
  const { min, max } = v;
  return {
    key: str(v["key"]),
    name: str(v["name"]) || str(v["key"]),
    type: v["type"] === "number" ? "number" : "string",
    ...(options.length > 0 && { options }),
    ...(typeof min === "number" && { min }),
    ...(typeof max === "number" && { max }),
    ...(v["required"] === true && { required: true }),
  };
}
export const paramsOf = (v: unknown): Param[] => list(v).flatMap((p) => paramOf(p) ?? []);

/** Команды единицы: свойство commands. Описания нет — команда без параметров. */
export const commandsOf = (v: unknown): Command[] =>
  list(v).flatMap((c) => (isRecord(c) && str(c["id"]) ? [{ id: str(c["id"]), params: paramsOf(c["params"]) }] : []));

/** Шаблоны системы СКУД: свойство unitOptions. */
export const templatesOf = (v: unknown): Template[] =>
  list(v).flatMap((o) =>
    isRecord(o) && str(o["model"])
      ? [
          {
            model: str(o["model"]),
            name: str(o["name"]) || str(o["model"]),
            events: strings(o["events"]),
            eventNames: namesOf(o["eventNames"]),
            eventParams: paramsOf(o["eventParams"]),
            operations: strings(o["operations"]),
            commands: commandsOf(o["commands"]),
          },
        ]
      : [],
  );

/** Шаблоны нескольких систем по коду модели. Один шаблон у двух систем — их события и детали вместе. */
export function mergedTemplates(systems: readonly { properties: Record<string, unknown> }[]): Map<string, Template> {
  const out = new Map<string, Template>();
  for (const x of systems.flatMap((s) => templatesOf(s.properties["unitOptions"]))) {
    const was = out.get(x.model);
    out.set(
      x.model,
      was
        ? {
            ...was,
            events: [...new Set([...was.events, ...x.events])],
            eventNames: { ...x.eventNames, ...was.eventNames },
            eventParams: [
              ...was.eventParams,
              ...x.eventParams.filter((p) => !was.eventParams.some((q) => q.key === p.key)),
            ],
          }
        : x,
    );
  }
  return out;
}

/** Событие шаблона словами: подпись, а без неё — само слово. */
export const eventNameOf = (template: Pick<Template, "eventNames"> | undefined, word: string) =>
  template?.eventNames[word] ?? word;

/** Описание параметров одно и то же: по ключам, типам, пределам и спискам. */
export const sameParams = (a: readonly Param[], b: readonly Param[]) => JSON.stringify(a) === JSON.stringify(b);

type Say = ReturnType<typeof useT>;
/** Подпись фазы события; значения, которых нет в словаре, — как есть. */
export function phaseText(t: Say, v: string): string {
  switch (v) {
    case "momentary":
      return t("rules.unit.phase.momentary");
    case "began":
      return t("rules.unit.phase.began");
    case "ended":
      return t("rules.unit.phase.ended");
    case "periodical":
      return t("rules.unit.phase.periodical");
    default:
      return v;
  }
}
/** Подпись состояния события. */
export function stateText(t: Say, v: string): string {
  switch (v) {
    case "normal":
      return t("rules.unit.state.normal");
    case "warning":
      return t("rules.unit.state.warning");
    case "alarm":
      return t("rules.unit.state.alarm");
    case "failure":
      return t("rules.unit.state.failure");
    default:
      return v;
  }
}
