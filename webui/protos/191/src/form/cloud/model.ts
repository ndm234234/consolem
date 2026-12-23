import type { Unit } from "../../core/api/gen/contract.schemas";
import type { System } from "../../core/kinds/system";
import { asFields, type FieldSchema } from "../schema";

/** Подключение домена к облаку (профиль vms.cloud/1): модель без React. */
export const CLOUD_PROFILE = "vms.cloud/1";

export interface Proxy {
  type: string;
  address?: string;
  user?: string;
  hasPassword?: boolean;
}
export interface Cloud {
  state: string;
  errorCode?: string;
  since?: string;
  cloudUrl?: string;
  proxy?: Proxy;
}
/** Состояние, как его сообщил сервер; нет — ещё не сообщил. */
export const cloudOf = (unit: Unit | undefined) => (unit?.status?.observed as { cloud?: Cloud } | undefined)?.cloud;

type Kinds = System["kinds"];
export const cloudKind = (kinds: Kinds) => [...kinds.values()].find((k) => k.implements?.includes(CLOUD_PROFILE));
const cloudSchema = (kinds: Kinds) => asFields(cloudKind(kinds)?.statusSchema).properties?.["cloud"];
/** Имя облака даёт сервер («AxxonNet», «ITV Cloud»): это название продукта, словарь его не переводит. */
export const cloudName = (kinds: Kinds) => cloudSchema(kinds)?.["x-label"]?.text;
export const defaultUrl = (kinds: Kinds) => {
  const value = cloudSchema(kinds)?.properties?.["cloudUrl"]?.default;
  return typeof value === "string" ? value : "";
};
export const bindAction = (kinds: Kinds) => cloudKind(kinds)?.actions?.find((a) => a.id === "cloud.bind");
export const unbindAction = (kinds: Kinds) => cloudKind(kinds)?.actions?.find((a) => a.id === "cloud.unbind");

export type TextSchema = FieldSchema & { pattern?: string };

/** Что не так с набранным по схеме параметра; null — всё верно. */
export function textProblem(value: string, schema: TextSchema | undefined): "empty" | "long" | "bad" | null {
  if (!value) return "empty";
  if (schema?.maxLength !== undefined && value.length > schema.maxLength) return "long";
  if (schema?.pattern !== undefined && !new RegExp(schema.pattern, "u").test(value)) return "bad";
  return null;
}
/** Адрес, который можно открыть ссылкой: только http и https. */
export function webLink(address: string): URL | null {
  try {
    const url = new URL(address);
    return url.protocol === "http:" || url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}
/** Хост с портом для подписи; адрес не разобрать — он сам. */
export const hostOf = (address: string) => webLink(address)?.host ?? address;
const HOST_CHARS = 32;
/** Длинный хост — с многоточием в середине: видны начало и домен верхнего уровня, а окно не растёт. */
export const shortHost = (host: string) =>
  host.length <= HOST_CHARS ? host : `${host.slice(0, HOST_CHARS / 2 - 1)}…${host.slice(-HOST_CHARS / 2)}`;

export interface ProxyForm {
  type: string;
  address: string;
  user: string;
  password: string;
  /** Поле пароля трогали: пустое значит «без пароля», а не «прежний» */
  touched: boolean;
}
/** Прокси тот же, что сохранён, — значит, и сохранённый пароль годится для него. */
export const sameProxy = (saved: Proxy | undefined, form: Pick<ProxyForm, "type" | "address" | "user">) =>
  !!saved &&
  saved.type === form.type &&
  (saved.address ?? "") === form.address.trim() &&
  (saved.user ?? "") === form.user.trim();

/** params.proxy команды: пароль не отправляем, когда годится сохранённый и поле не трогали. */
export function proxyParams(form: ProxyForm, saved: Proxy | undefined) {
  if (form.type === "none") return { type: "none" };
  const user = form.user.trim();
  const keep = !form.touched && !!saved?.hasPassword && sameProxy(saved, form);
  return {
    type: form.type,
    address: form.address.trim(),
    ...(user && { user }),
    ...(!keep && { password: form.password }),
  };
}

/**
 * Чем кончилось подключение; null — ещё идёт или прочитано прежнее состояние (before — каким оно было до команды).
 * Время не сравниваем, только отличаем: часы сервера могли перевести назад, пока он подключал домен.
 */
export function outcomeOf(cloud: Cloud | undefined, before: Cloud | undefined): "done" | "failed" | "cancelled" | null {
  if (!cloud || (cloud.state === before?.state && cloud.since === before.since)) return null;
  if (cloud.state === "connected" || cloud.state === "connectionLost") return "done";
  if (cloud.state !== "disconnected") return null;
  return cloud.errorCode ? "failed" : "cancelled";
}

/** Когда письма в режиме облака не уйдут или могут не уйти. */
export function mailTrouble(cloud: Cloud | undefined): "disconnected" | "connectionLost" | null {
  return cloud?.state === "disconnected" || cloud?.state === "connectionLost" ? cloud.state : null;
}
