import { expect, test } from "vitest";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import type { AgtQuestion } from "./types";
import { aiOf, gitOf, oldestFirst, questionOf } from "./units";

const unit = (properties: object, observed: object = {}, secrets?: Record<string, boolean>) =>
  ({ uid: "u", kind: "k", name: "имя", version: "3", properties, status: { observed }, secrets }) as unknown as Unit;

test("вопросы: самый старый первым, без времени — в конце", () => {
  const q = (title: string, opened_at: number | null) => ({ title, opened_at }) as AgtQuestion;
  const list = [q("новый", 300), q("без времени", null), q("старый", 100), q("средний", 200), q("тоже без", null)];
  expect(list.toSorted(oldestFirst).map((x) => x.title)).toEqual([
    "старый",
    "средний",
    "новый",
    "без времени",
    "тоже без",
  ]);
  expect(questionOf(unit({ openedAt: "2026-12-22T10:00:00Z" })).opened_at).toBe(Date.parse("2026-12-22T10:00:00Z"));
  expect(questionOf(unit({})).opened_at).toBeNull();
});

test("состояние учётной записи: слова контракта — в состояния экрана, причина отказа не теряется", () => {
  const state = (s: string) => aiOf(unit({}, { state: s, lastError: "401" })).state;
  expect(["available", "busy", "exhausted", "draining", "disabled", "auth_error"].map(state)).toEqual([
    "ready",
    "busy",
    "cooldown",
    "drain",
    "disabled",
    "auth_error",
  ]);
  expect(aiOf(unit({}, { state: "auth_error", lastError: "401" })).last_error).toBe("401");
  // Система состояние не назвала
  expect(aiOf(unit({})).state).toBe("ready");
});

test("секрет — только признак; проверки ещё не было — не «доступа нет»", () => {
  expect(aiOf(unit({}, {}, { secret: true }))).toMatchObject({ has_secret: true, has_password: false, version: "3" });
  expect(gitOf(unit({}, {})).last_probe_ok).toBeNull();
  expect(gitOf(unit({}, { checkOk: false, lastError: "нет ключа" }))).toMatchObject({
    last_probe_ok: false,
    last_error: "нет ключа",
  });
});
