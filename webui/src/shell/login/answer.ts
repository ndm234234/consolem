import { DomainSignInOutcome, type DomainSignIn, type SignInAttempt } from "../../core/api/gen/contract.schemas";
import { keyOf } from "./memory";

/** Как домен ответил на вход; connecting — ответа ещё нет */
export type Outcome = "connecting" | DomainSignInOutcome;
export type Answer = Partial<Omit<DomainSignIn, "outcome">> & { outcome: Outcome };
/** Ответы доменов по ключу адреса */
export type Answers = Record<string, Answer>;

const KNOWN = new Set<string>(Object.values(DomainSignInOutcome));
const isOutcome = (x: string): x is DomainSignInOutcome => KNOWN.has(x);

/** Ответы попытки; незнакомый ответ — refused: так велит контракт. */
export function answersOf(attempt: SignInAttempt): Answers {
  return Object.fromEntries(
    attempt.domains.map((d) => [keyOf(d.address), { ...d, outcome: isOutcome(d.outcome) ? d.outcome : "refused" }]),
  );
}

/** Шаг, которого ждут домены, — по порядку: код, новый пароль, второй человек. null — шагов нет. */
export function nextStep(answers: Answers): "code" | "password" | "supervisor" | null {
  const all = Object.values(answers);
  if (all.some((a) => a.outcome === "code")) return "code";
  if (all.some((a) => a.outcome === "expired")) return "password";
  if (all.some((a) => a.outcome === "confirm")) return "supervisor";
  return null;
}

/** Части списка не длиннее size: сервер берёт не больше domainsMax адресов за раз. */
export const chunks = <T>(list: readonly T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

/**
 * Одна причина отказа на все домены: сказать её один раз, а не в каждой строке. Домен с другим ответом или с другим
 * текстом причины — null: причины остаются в строках. Неверная пара — одна причина и при разном числе попыток: тогда
 * общий ответ без попыток, их называет строка домена. Один домен: общая только неверная пара — её исправляют в полях.
 */
export function commonRefusal(replies: Answer[], text: (a: Answer) => string): Answer | null {
  const [first] = replies;
  if (!first || !REFUSALS.has(first.outcome) || (replies.length === 1 && first.outcome !== "wrong")) return null;
  if (!replies.every((a) => a.outcome === first.outcome)) return null;
  if (replies.every((a) => text(a) === text(first))) return first;
  return first.outcome === "wrong" ? { outcome: "wrong" } : null;
}
const REFUSALS = new Set<Outcome>(["wrong", "noAnswer", "locked", "schedule", "refused"]);
