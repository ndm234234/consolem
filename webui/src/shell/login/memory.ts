import type { SignInAttempt } from "../../core/api/gen/contract.schemas";
import { readStored, writeStored } from "../../core/stored";

const KEY = "consolem.login.domains";

/**
 * Домен, который помнит браузер: адрес, а с прошлых входов — имя и последний вход. До входа сервер имён не раскрывает:
 * имя домена знает только этот браузер.
 */
export interface Known {
  address: string;
  name?: string;
  lastIn?: { at: string; login: string };
}
/** Ключ адреса: сервер сравнивает адреса без регистра и пробелов по краям. */
export const keyOf = (address: string) => address.trim().toLowerCase();

function isKnown(x: unknown): x is Known {
  return typeof x === "object" && x !== null && "address" in x && typeof x.address === "string" && !!x.address.trim();
}
export function readKnown(): Known[] {
  const list = readStored(KEY);
  return Array.isArray(list) ? list.filter(isKnown) : [];
}
export const writeKnown = (list: Known[]) => {
  writeStored(KEY, list);
};

/**
 * Список доменов после ответа сервера: имя — какое сервер назвал, последний вход — у вошедших. Адреса списка
 * браузер запоминает в его порядке.
 */
export function afterAnswer(
  list: Known[],
  attempt: SignInAttempt,
  prev: SignInAttempt | null,
  login: string,
  at: string,
): Known[] {
  const answer = new Map(attempt.domains.map((d) => [keyOf(d.address), d]));
  // Последний вход — только у доменов, которые вошли этим ответом: шаг другого домена их вход не переписывает
  const before = new Set((prev?.domains ?? []).filter((d) => d.outcome === "done").map((d) => keyOf(d.address)));
  return list.map((known) => {
    const d = answer.get(keyOf(known.address));
    if (!d) return known;
    return {
      ...known,
      ...(d.name && { name: d.name }),
      ...(d.outcome === "done" && !before.has(keyOf(d.address)) && { lastIn: { at, login } }),
    };
  });
}

/** Последний логин, с которым входили из этого браузера: его ставит окно после конца сессии. */
export function lastLogin(list: Known[]): string {
  const last = list
    .map((d) => d.lastIn)
    .filter((x) => !!x)
    .sort((a, b) => b.at.localeCompare(a.at))[0];
  return last?.login ?? "";
}

/** Домен в окне входа: id — ключ адреса. Имени нет — сервер назовёт его после входа. */
export interface Domain extends Known {
  id: string;
}

/** Новый адрес домена id: "empty" — адреса нет, "dup" — он уже у другого домена, null — адрес прежний. */
export function changeAddress(
  form: { domains: Domain[]; picked: Set<string> },
  id: string,
  address: string,
): { domains: Domain[]; picked: Set<string> } | "empty" | "dup" | null {
  const next = { id: keyOf(address), address: address.trim() };
  if (!next.id) return "empty";
  if (next.id === id) return null;
  if (form.domains.some((d) => d.id === next.id)) return "dup";
  return {
    // Это другой сервер: прежнее имя и последний вход к нему не относятся
    domains: form.domains.map((d) => (d.id === id ? next : d)),
    picked: new Set([...form.picked].map((x) => (x === id ? next.id : x))),
  };
}
