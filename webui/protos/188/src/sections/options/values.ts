import { isRecord } from "../../core/draft/draft";
import type { AccessPolicy, AccessPolicyPatch, Unit, UnitPatch } from "../../core/api/gen/contract.schemas";
import type { FieldSchema } from "../../form/schema";
import type { Setting } from "./settings";

export const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const listOf = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);
/** Отметки в списке: человек видел shown и сделал wanted, а на сервере уже now — меняем только то, что он отметил и снял. */
export function relist(shown: unknown, wanted: unknown, now: unknown): unknown[] {
  const [seen, next, current] = [listOf(shown), listOf(wanted), listOf(now)];
  const kept = current.filter((v) => next.includes(v) || !seen.includes(v));
  return [...kept, ...next.filter((v) => !seen.includes(v) && !kept.includes(v))];
}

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
  return {
    ...setting,
    ...(control.type === "select" &&
      known && { control: { ...control, options: control.options.filter(([v]) => known.includes(v)) } }),
    ...(min !== undefined && { min }),
    ...(schema.maximum !== undefined && { max: schema.maximum }),
    ...(initial !== undefined && { initial }),
  };
}

/** Система исполняет AccessPolicy.twoFactorAll (0.99.0). */
export const twoFactorAllOn = (policy: AccessPolicy | undefined, policyFields?: readonly string[]) =>
  !!policy && "twoFactorAll" in policy && (policyFields?.includes("twoFactorAll") ?? true);

export function valueOf(setting: Setting, unit: Unit, policy: AccessPolicy | undefined): unknown {
  if (setting.policy === "twoFactor" && policy?.twoFactorAll) return "all";
  if (setting.policy) return policy?.[setting.policy];
  const value = dig(unit.properties, setting.property ?? []);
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

/** Правка домена: Merge Patch заменяет список целиком. */
export function unitPatch(setting: Setting, unit: Unit, schema: FieldSchema | undefined, value: unknown): UnitPatch {
  const path = setting.property ?? [];
  let next = value;
  if (setting.item !== undefined) {
    const now: unknown = dig(unit.properties, path) ?? schema?.default;
    const rest = (Array.isArray(now) ? (now as unknown[]) : []).filter((v) => v !== setting.item);
    next = value === true ? [...rest, setting.item] : rest;
  }
  return { properties: path.reduceRight<unknown>((inner, key) => ({ [key]: inner }), next) as Record<string, unknown> };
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
