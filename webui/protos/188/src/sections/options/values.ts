import { isRecord, same as sameValue } from "../../core/draft/draft";
import type { AccessPolicy, AccessPolicyPatch, Unit } from "../../core/api/gen/contract.schemas";
import { isNullable, type FieldSchema } from "../../form/schema";
import type { Control, Setting } from "./settings";

export const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const dig = (from: unknown, path: readonly string[]): unknown =>
  path.reduce<unknown>((v, key) => (isRecord(v) ? v[key] : undefined), from);

/** Поле схемы вида «домен». Нет — этой опции в системе нет. */
export function schemaOf(setting: Setting, domain: FieldSchema): FieldSchema | undefined {
  return setting.property?.reduce<FieldSchema | undefined>((s, key) => s?.properties?.[key], domain);
}

/** Опция с пределами и умолчанием, как их объявила система. null — опции нет. */
export function declared(
  setting: Setting,
  domain: FieldSchema,
  policy: AccessPolicy | undefined,
  /** reference.access.policyFields: какие поля политики система исполняет. Списка нет — все */
  policyFields?: readonly string[],
): Setting | null {
  if (setting.policy) {
    if (!policy || !(setting.policy in policy) || !(policyFields?.includes(setting.policy) ?? true)) return null;
    // «Всем пользователям» — поле twoFactorAll (0.99.0): система без него этого значения не предлагает
    if (setting.policy === "twoFactor" && setting.control.type === "select" && !twoFactorAllOn(policy, policyFields))
      return {
        ...setting,
        control: { ...setting.control, options: setting.control.options.filter(([v]) => v !== "all") },
      };
    return setting;
  }
  const schema = schemaOf(setting, domain);
  if (!schema) return null;
  const initial: unknown =
    setting.item === undefined || !Array.isArray(schema.default)
      ? schema.default
      : schema.default.includes(setting.item);
  // Ноль у числа с «без предела» — его отсутствие; предел «от 0», как в схеме и в старой консоли
  const min = schema.minimum;
  // Значений, которых система не объявила, в списке нет: в Axxon One — поставщиков карт для России
  const { control } = setting;
  const known = schema.enum;
  const nullable = isNullable(schema);
  return {
    ...(min !== undefined && min > 0 ? withoutZero(setting) : setting),
    ...(control.type === "select" &&
      known && { control: { ...control, options: control.options.filter(([v]) => known.includes(v)) } }),
    // Система не знает «не задано» — флажка нет
    ...(control.type === "number" && control.unset && !nullable && { control: withoutUnset(control) }),
    ...(nullable && { nullable }),
    ...(min !== undefined && { min }),
    ...(schema.maximum !== undefined && { max: schema.maximum }),
    ...(initial !== undefined && { initial }),
  };
}

/** Ноль система не принимает: и слов о нём нет. */
function withoutZero({ help, helpZero, notes = [], ...rest }: Setting): Setting {
  return { ...rest, ...(help && !helpZero && { help }), notes: notes.filter((n) => n.value !== 0) };
}

/** Сервер этого срока не прислал: записать «Не задано» поверх отсутствия нельзя, поэтому флажка нет. */
export function settingAt(setting: Setting, units: readonly Unit[]): Setting {
  const { control } = setting;
  const isKnown = (u: Unit) => dig(u.properties, setting.property ?? []) !== undefined;
  return control.type === "number" && control.unset && !units.every(isKnown)
    ? { ...setting, control: withoutUnset(control) }
    : setting;
}

const withoutUnset = ({ unit, off }: Extract<Control, { type: "number" }>): Control => ({
  type: "number",
  ...(unit && { unit }),
  ...(off && { off }),
});

/** Система исполняет AccessPolicy.twoFactorAll (0.99.0). */
export const twoFactorAllOn = (policy: AccessPolicy | undefined, policyFields?: readonly string[]) =>
  !!policy && "twoFactorAll" in policy && (policyFields?.includes("twoFactorAll") ?? true);

/** Значение политики входа. */
export function policyValue({ policy: field }: Setting, policy: AccessPolicy | undefined): unknown {
  if (field === "twoFactor" && policy?.twoFactorAll) return "all";
  return field && policy?.[field];
}
export function valueOf(setting: Setting, unit: Unit, policy: AccessPolicy | undefined): unknown {
  if (setting.policy) return policyValue(setting, policy);
  const value = dig(unit.properties, setting.property ?? []);
  if (value === null && setting.nullable) return null;
  if (setting.item === undefined) return value ?? setting.initial;
  return Array.isArray(value) ? value.includes(setting.item) : setting.initial;
}

/** «Всем» — twoFactorAll вместе с twoFactor: admins: система, которая поля не знает, требует 2FA хотя бы у администраторов. */
export function policyPatch(setting: Setting, value: unknown, now?: AccessPolicy): AccessPolicyPatch {
  if (setting.policy !== "twoFactor") return { [setting.policy ?? ""]: value };
  if (value === "all") return { twoFactor: "admins", twoFactorAll: true };
  return {
    twoFactor: value as NonNullable<AccessPolicyPatch["twoFactor"]>,
    ...(now?.twoFactorAll && { twoFactorAll: false }),
  };
}

/** Порядок строк в списке не важен: флажок сняли и вернули — список прежний. */
const inOrder = (v: unknown) => (Array.isArray(v) && v.every((x) => typeof x === "string") ? v.toSorted() : v);
/** Значение свойства после правки. Вернули то, что действует на сервере, — его прежнее значение: такой правки в плане нет.
 * server — домен с сервера, drafted — он же с правками: флажок меняет в списке только свой элемент. */
export function nextOf(
  setting: Setting,
  server: Unit,
  drafted: Unit,
  schema: FieldSchema | undefined,
  value: unknown,
): unknown {
  const path = setting.property ?? [];
  const saved = dig(server.properties, path);
  let next = value;
  if (setting.item !== undefined) {
    const now: unknown = dig(drafted.properties, path) ?? schema?.default;
    const rest = (Array.isArray(now) ? (now as unknown[]) : []).filter((v) => v !== setting.item);
    next = value === true ? [...rest, setting.item] : rest;
  }
  const isUnset = saved === undefined || (saved === null && !(schema && isNullable(schema)));
  const acts = isUnset ? (schema?.default ?? (typeof next === "string" ? "" : undefined)) : saved;
  return sameValue(inOrder(next), inOrder(acts)) ? saved : next;
}

export const UNITS = [3600, 60, 1] as const;
/** Секунды — в самой крупной единице, в которую делятся без остатка. */
export const unitOf = (sec: number) => UNITS.find((u) => sec % u === 0) ?? 1;

/** «55.75, 37.61» → точка; null — не точка. */
export function parsePoint(text: string): { lat: number; lon: number } | null {
  const [lat, lon, ...more] = text
    .split(/[,;\s]+/)
    .filter(Boolean)
    .map(Number);
  if (lat === undefined || lon === undefined || more.length) return null;
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}
const OCTET = "(25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9]?[0-9])";
const IPV4 = new RegExp(`^(${OCTET}\\.){3}${OCTET}$`);
/** Адреса клиентов «10.0.0.0/8, 192.168.1.5» — диапазоны контракта (без префикса — один адрес). null — есть негодный. */
export function parseRanges(text: string): { address: string; prefix: number }[] | null {
  const out: { address: string; prefix: number }[] = [];
  for (const part of new Set(text.split(/[,;\s]+/).filter(Boolean))) {
    const [address = "", prefix = "32", ...more] = part.split("/");
    const n = Number(prefix);
    if (more.length || !IPV4.test(address) || !/^\d+$/.test(prefix) || n < 1 || n > 32) return null;
    out.push({ address, prefix: n });
  }
  return out;
}
/** Диапазон адресов словами: «10.0.0.0/8»; один адрес — без префикса. */
export const rangeText = (v: unknown) =>
  isRecord(v) && typeof v.address === "string"
    ? v.prefix === 32
      ? v.address
      : `${v.address}/${String(v.prefix)}`
    : String(v);

export const isOffline = (domain: Unit) => domain.status?.link === "offline";
