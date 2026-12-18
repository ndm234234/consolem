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
