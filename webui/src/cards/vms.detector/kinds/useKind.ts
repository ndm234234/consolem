import { useEffect } from "react";
import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { isRecord } from "../../../core/draft/draft";
import { editUnit, useDrafts } from "../../../core/draft/drafts";
import type { Settings } from "../../../form/detectors/family";
import type { FieldSchema } from "../../../form/schema";
import { CHIPS_ALL, CHIPS_DEFAULT, forKind, isShown, kindKey } from "./table";

/** Умолчания вложенных полей, которых нет в схеме: «нет поля» в описании профиля vms.detector/1 1.10. */
export const NESTED_DEFAULT: Readonly<Record<string, unknown>> = {
  "liveness.algorithm": "none",
  "liveness.threshold": 30,
  "faceAttributes.ageGender": false,
  "faceAttributes.algorithm": "none",
  "repeatFilter.enabled": false,
  "repeatFilter.similarity": 85,
  "repeatFilter.periodSec": 120,
  vehicleAttributes: false,
  processor: "cpu",
};

/** Ошибки полей окна, которые видит только консоль (номера классов, файл нейросети): uid детектора → место → причина.
 * С ними «Применить» не пускает: сервер отказал бы. */
type Errors = Readonly<Record<string, Readonly<Record<string, string>>>>;
const fieldErrors = createStore<Errors>(() => ({}));
/** Первая ошибка полей детектора; null — нет. */
export const useFieldErrors = (uid: string) => useStore(fieldErrors, (s) => Object.values(s[uid] ?? {})[0] ?? null);
function setFieldError(uid: string, place: string, text: string | null) {
  fieldErrors.setState((s) => {
    const { [place]: _, ...rest } = s[uid] ?? {};
    if (text === null && !_) return s;
    if (text !== null && _ === text) return s;
    return { ...s, [uid]: text === null ? rest : { ...rest, [place]: text } };
  }, true);
}
/** Место сообщает свою ошибку, пока оно на экране. */
export function useFieldError(uid: string, place: string, text: string | null) {
  useEffect(() => {
    setFieldError(uid, place, text);
    return () => setFieldError(uid, place, null);
  }, [uid, place, text]);
}

/** Поля окна детектора по схеме объекта: значение с правками черновика, правка, видимость. */
export function useKind(unit: Unit, schema: FieldSchema, settings: Settings) {
  const edits = useDrafts((s) => s.drafts[unit.uid])?.edits ?? [];
  const key = kindKey(settings.values, settings.builtin);
  /** Поле схемы, которое окно показывает этому детектору: вид подходит, поле есть и сервер его не прячет. */
  const prop = (name: string): FieldSchema | null => {
    if (!forKind(name, settings.values, settings.builtin)) return null;
    const p = schema.properties?.[name];
    return p && !p["x-hidden"] ? p : null;
  };
  const sub = (path: string): FieldSchema | null => {
    const [name = "", inner] = path.split(".");
    const p = prop(name);
    return inner ? (p?.properties?.[inner] ?? null) : p;
  };
  /** Значение без умолчания: объект вместе со своими правками по ключам. */
  const raw = (name: string): unknown => {
    const own = settings.values[name];
    const typed = edits.filter((e) => e.path[0] === "properties" && e.path[1] === name && e.path.length === 3);
    if (!typed.length) return own ?? undefined;
    const merged = new Map(Object.entries(isRecord(own) ? own : {}));
    for (const e of typed) {
      const k = e.path[2] ?? "";
      if (e.value === undefined || e.value === null) merged.delete(k);
      else merged.set(k, e.value);
    }
    return Object.fromEntries(merged);
  };
  const byDefault = (path: string): unknown => {
    const s = sub(path);
    if (s?.default !== undefined) return s.default;
    if (NESTED_DEFAULT[path] !== undefined) return NESTED_DEFAULT[path];
    const [name = ""] = path.split(".");
    const p = prop(name);
    if (p?.items?.enum && CHIPS_ALL.includes(name)) return p.items.enum;
    return CHIPS_DEFAULT[name];
  };
  const get = (path: string): unknown => {
    const [name = "", inner] = path.split(".");
    const v = raw(name);
    const at = inner ? (isRecord(v) ? v[inner] : undefined) : v;
    return at === undefined || at === null ? byDefault(path) : at;
  };
  /** Правка: вложенное поле — своим ключом, чужая правка другого ключа на сервере остаётся. */
  const set = (path: string, value: unknown) => {
    const [name = "", inner] = path.split(".");
    if (inner) {
      editUnit(unit, ["properties", name, inner], value);
      return;
    }
    // Вернули значение сервера — правки нет
    settings.set(name, value);
  };
  return {
    uid: unit.uid,
    key,
    prop,
    sub,
    raw,
    /** Значение на сервере, без правок черновика */
    saved: (name: string): unknown => unit.properties[name],
    get,
    byDefault,
    set,
    shown: (name: string) => isShown(key, name, get),
    /** Поле можно менять: вложенное — вместе со своим свойством */
    open: (path: string) => settings.open(path.split(".")[0] ?? ""),
  };
}
export type Kind = ReturnType<typeof useKind>;
