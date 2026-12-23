import { expect, test } from "vitest";
import { closePlans, current, entryOf, fromSaved, hasPassword, headState, newChat, toSave, type Entry } from "./chat";

const said = (text: string): Entry => ({ type: "user", text });
const plan: Entry = {
  type: "plan",
  plan: {
    id: "p",
    summary: "Выключить запись",
    items: [{ uid: "u", name: "Вход", version: "1", changes: [], patch: {} }],
  },
};

test("живой — только ответ на последнюю реплику", () => {
  expect(current({ entries: [said("а"), plan] }, "plan")?.plan.id).toBe("p");
  expect(current({ entries: [said("а"), plan, said("б")] }, "plan")).toBeNull();
});

test("план, который не применить, — строка с именами", () => {
  expect(closePlans([plan])).toEqual([{ type: "past", text: "Выключить запись\n· Вход" }]);
});

test("шапка: вопрос важнее готового ответа, готовый — идущего", () => {
  const run = { ...newChat(), turn: { line: "", abort: new AbortController() } };
  const ready = { ...newChat(), unread: true, entries: [said("а"), { type: "answer", text: "" } as const] };
  const wait = { ...ready, entries: [said("а"), plan] };
  expect(headState([run])).toBe("run");
  expect(headState([run, ready])).toBe("ready");
  expect(headState([run, ready, wait])).toBe("wait");
  expect(headState([newChat()])).toBe("");
});

test("разговор с паролем в браузере не остаётся, прерванный ход помечен", () => {
  const entries = [said("смени пароль на 123")];
  const turn = { line: "", abort: new AbortController() };
  const [saved] = toSave([{ ...newChat(), title: "смени пароль", entries, secret: true, context: "x" }]);
  expect(saved).toMatchObject({ title: "", entries: [], context: null });
  const [lost] = toSave([{ ...newChat(), entries: [said("а")], turn }, newChat()]);
  expect(lost && fromSaved(lost)).toMatchObject({ lost: true, unread: true, turn: null });
  expect(toSave([newChat()])).toEqual([]);
});

test("слова о пароле", () => {
  expect(["смени Пароль", "мой пасс 1", "password", "токен Qw7zz9", "ключ доступа 1"].every(hasPassword)).toBe(true);
  expect(["Authorization: Bearer Qw7zz9", "API key Qw7zz9", "API-ключ Qw7zz9", "access_key=1"].every(hasPassword)).toBe(
    true,
  );
  expect(["пассажир", "компас", "ключ лицензии", "включи камеру"].some(hasPassword)).toBe(false);
});

test("ход работы и ошибка — не строки ленты", () => {
  expect(entryOf({ type: "progress", text: "читаю" })).toBeNull();
  expect(entryOf({ type: "refused", text: "нельзя" })).toEqual({ type: "error", text: "нельзя" });
});
