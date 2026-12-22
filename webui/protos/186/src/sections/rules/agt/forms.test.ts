import { describe, expect, test } from "vitest";
import { aiSecrets, changedOf, numberOf } from "./forms";
import { allowedEnginesFor, allowedKindsFor, isKnownVendor } from "./modelCatalog";
import { uploadSkills } from "./skillUpload";
import type { AiAccount } from "./types";

describe("numberOf", () => {
  const range = { min: 30, max: 1000, usual: 100 };
  test("записанное остаётся, даже если форма такого не предложила бы; 0 — значение", () => {
    expect(numberOf("0", 0, range)).toBe(0);
    expect(numberOf("5000", 5000, range)).toBe(5000);
  });
  test("новое — в пределах, пустое и не число — обычное", () => {
    expect(numberOf("0", 50, { ...range, min: 0 })).toBe(0);
    expect(numberOf("5", 50, range)).toBe(30);
    expect(numberOf("5000", undefined, range)).toBe(1000);
    expect(numberOf(" ", 50, range)).toBe(100);
    expect(numberOf("много", 50, range)).toBe(100);
  });
});

test("changedOf: в правку идёт только изменённое; у новой записи — всё", () => {
  const was = { priority: 0, models: ["a", "b"], name: "x" };
  expect(changedOf({ priority: 0, models: ["a", "b"] }, was)).toEqual({});
  expect(changedOf({ priority: 1, models: ["b", "a"], secret: null }, was)).toEqual({
    priority: 1,
    models: ["b", "a"],
    secret: null,
  });
  expect(changedOf({ priority: 0 }, null)).toEqual({ priority: 0 });
});

describe("aiSecrets", () => {
  const way = { auth_method: "key", vendor: "custom", base_url: "https://a", proxy_url: "" } as const;
  const was = { ...way, has_secret: true, has_password: false } as AiAccount;
  const none = { secret: "", password: "" };
  test("ничего не ввели и не сменили — секреты не трогаем", () => {
    expect(aiSecrets(was, way, none)).toEqual({});
  });
  test("адрес тот же способ входа другой — прежний ключ стирается, новый пароль идёт", () => {
    expect(aiSecrets(was, { ...way, auth_method: "password" }, { secret: "", password: " p " })).toEqual({
      auth_secret: null,
      auth_password_secret: "p",
    });
    expect(aiSecrets(was, { ...way, auth_method: "profile" }, none)).toEqual({ auth_secret: null });
  });
  test("сменили адрес без нового ключа — ключ не стираем: сервер попросит его", () => {
    expect(aiSecrets(was, { ...way, proxy_url: "http://p" }, none)).toEqual({});
  });
  test("набранное для другого способа не отправляем; у новой записи стирать нечего", () => {
    expect(aiSecrets(null, way, { secret: "k", password: "лишний" })).toEqual({ auth_secret: "k" });
    expect(aiSecrets(null, { ...way, auth_method: "profile" }, { secret: "k", password: "" })).toEqual({});
  });
});

test("незнакомый поставщик: оба вида доступа и запросы HTTP", () => {
  const vendor = "mistral" as AiAccount["vendor"];
  expect(isKnownVendor(vendor)).toBe(false);
  expect(allowedKindsFor(vendor)).toEqual(["oauth_cli", "api_key"]);
  expect(allowedEnginesFor(vendor, "api_key")).toEqual(["api"]);
});

test("uploadSkills: отказ по одному файлу остальных не останавливает", async () => {
  const refusal = new Error("занято");
  const file = (name: string) => new File(["текст"], name);
  const out = await uploadSkills([file("a.md"), file("два слова.md"), file("b.md"), file("c.md")], (name) =>
    name === "b.md" ? Promise.reject(refusal) : Promise.resolve(),
  );
  expect(out).toEqual({
    added: ["a.md", "c.md"],
    failed: [
      { name: "два слова.md", error: null },
      { name: "b.md", error: refusal },
    ],
  });
});
