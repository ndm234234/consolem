import type { ReferenceAccess } from "../../core/api/gen/contract.schemas";
import type { MessageKey } from "../../core/i18n/languages";
import type { AccessState } from "./model";

const isTaken = (list: readonly { name: string }[], name: string) =>
  list.some((x) => x.name.trim().toLowerCase() === name.trim().toLowerCase());
export const nameProblem = (list: readonly { name: string }[], name: string): MessageKey | null =>
  !name.trim() ? "access.fillIn" : isTaken(list, name) ? "access.nameTaken" : null;
/** selfId — чей это логин сейчас: свой прежний логин не занят. */
export function loginProblem(login: string, state: AccessState, selfId?: string): MessageKey | null {
  if (!login.trim()) return "access.fillIn";
  if (/\s/.test(login) || login.length > 64) return "access.badLogin";
  return state.users.some((u) => u.id !== selfId && u.login.toLowerCase() === login.toLowerCase())
    ? "access.loginTaken"
    : null;
}
export const emailProblem = (email: string): MessageKey | null =>
  email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ? "access.badEmail" : null;

type Policy = ReferenceAccess["passwordPolicy"];
/** Правила пароля и выполнены ли они. */
export function passwordRules(policy: Policy, password: string, login: string): [MessageKey, boolean][] {
  const letter = /\p{L}/u.test(password);
  const digit = /\d/.test(password);
  const name = login.trim().toLowerCase();
  const rules: [MessageKey, boolean][] = [["access.password.length", password.length >= policy.minLength]];
  if (policy.letter && policy.digit) rules.push(["access.password.letterDigit", letter && digit]);
  else if (policy.letter) rules.push(["access.password.letter", letter]);
  else if (policy.digit) rules.push(["access.password.digit", digit]);
  if (policy.notLogin) rules.push(["access.password.notLogin", !name || !password.toLowerCase().includes(name)]);
  return rules;
}
export function passwordProblem(policy: Policy, password: string, login: string): MessageKey | null {
  if (!password) return "access.fillIn";
  return passwordRules(policy, password, login).every(([, ok]) => ok) ? null : "access.password.bad";
}
/** Пароль ввели второй раз иначе. Первого поля нет — об этом скажет оно. */
export const againProblem = (password: string, again: string): MessageKey | null =>
  password && password !== again ? "access.password.mismatch" : null;
// Без похожих знаков: пароль диктуют и переписывают
const LETTERS = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ";
const DIGITS = "23456789";
/** Случайный пароль: каждая четвёртая — цифра. */
export function makePassword(length: number): string {
  const random = crypto.getRandomValues(new Uint32Array(length));
  return Array.from(random, (x, i) => {
    const from = i % 4 === 3 ? DIGITS : LETTERS;
    return from.charAt(x % from.length);
  }).join("");
}
