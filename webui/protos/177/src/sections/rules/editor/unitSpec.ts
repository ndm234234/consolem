import { isRecord } from "../../../core/draft/draft";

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
  eventParams: Param[];
}

const str = (v: unknown) => (typeof v === "string" ? v : "");
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const strings = (v: unknown): string[] => list(v).filter((x): x is string => typeof x === "string");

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
            eventParams: paramsOf(o["eventParams"]),
          },
        ]
      : [],
  );

/** Описание параметров одно и то же: по ключам, типам, пределам и спискам. */
export const sameParams = (a: readonly Param[], b: readonly Param[]) => JSON.stringify(a) === JSON.stringify(b);
