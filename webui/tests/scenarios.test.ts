import { describe, expect, test } from "vitest";
import { answer, checksIn, isCode, missing, pushed } from "../tools/scenarios.mjs";

const known = { file: (f: string) => f === "e2e/react/old.spec.ts", goal: (id: string) => id === "ЦП-01" };
const commit = (message: string, src: string[] = [], added: string[] = [], touched = added) => ({
  sha: "",
  message,
  src,
  added,
  touched,
});
const CODE = ["webui/src/ui/Menu.tsx"];
const SCENARIO = ["webui/e2e/react/menu.spec.ts"];
const GOAL = ["webui/e2e/goals/menu.spec.ts"];
const needs = (...commits: ReturnType<typeof commit>[]) => missing(commits, known).map((m) => m.need);

test("код консоли — то, от чего зависит поведение: без юнит-тестов, витрины, типов API и прототипов", () => {
  expect(["webui/src/ui/Menu.tsx", "webui/src/core/draft/apply.ts"].every(isCode)).toBe(true);
  const others = [
    "webui/src/core/draft/apply.test.ts",
    "webui/src/ui/Menu.stories.tsx",
    "webui/src/core/api/gen/contract.ts",
    "webui/src/rtl.css",
    "webui/lang/ru.json",
    "webui/protos/190/src/ui/Menu.tsx",
    "api/server.js",
  ];
  expect(others.filter(isCode)).toEqual([]);
});

describe("новая проверка в сценарии", () => {
  const diff = (file: string, ...rows: string[]) =>
    [`diff --git a/${file} b/${file}`, `--- a/${file}`, `+++ b/${file}`, "@@ -1 +1 @@", ...rows].join("\n");

  const file = "webui/e2e/react/a.spec.ts";
  const none = { touched: [], added: [] };

  test("добавленный expect или test — проверка, поправленный шаг без expect — нет", () => {
    expect(checksIn(diff(file, "+  await expect(row).toBeVisible();"))).toEqual({ touched: [file], added: [file] });
    expect(checksIn(diff("webui/e2e/goals/a.spec.ts", '+test("цель", async () => {')).added).toHaveLength(1);
    expect(checksIn(diff("webui/e2e/goals/goal.ts", "+  await expect.poll(read).toBe(1);")).added).toHaveLength(1);
    expect(checksIn(diff(file, '+  await page.getByText("Новое имя").click();'))).toEqual(none);
  });

  test("переписанная проверка — тронута, но не добавлена", () => {
    const rewritten = diff(file, "-  await expect(row).toBeVisible();", "+  await expect(row).toBeHidden();");
    expect(checksIn(rewritten)).toEqual({ touched: [file], added: [] });
  });

  test("убранная проверка, скорость и файл не из сценариев — не проверка", () => {
    expect(checksIn(diff(file, "-  await expect(row).toBeVisible();"))).toEqual(none);
    expect(checksIn(diff("webui/e2e/perf/a.spec.ts", "+  expect(ms).toBeLessThan(9);"))).toEqual(none);
    expect(checksIn(diff("webui/src/a.test.ts", "+  expect(1).toBe(1);"))).toEqual(none);
  });
});

describe("строка в сообщении коммита", () => {
  const say = (text: string, word: "Сценарий" | "Цель" = "Сценарий") => answer(`React: х\n\n${text}\n`, word, known);

  test("готовый сценарий, цель или причина — годятся", () => {
    expect(say("Сценарий: e2e/react/old.spec.ts")).toBe("");
    expect(say("Сценарий: ЦП-01")).toBe("");
    expect(say("Сценарий: не нужен — переименована функция, поведение прежнее")).toBe("");
    expect(say("Цель: ЦП-01", "Цель")).toBe("");
    expect(say("Цель: не нужна — в отчёт добавлена одна строка", "Цель")).toBe("");
  });

  test("нет строки — нет ответа; пустая причина и то, чего нет, — не ответ", () => {
    expect(say("просто текст")).toBeNull();
    expect(say("Сценарий: не нужен")).toContain("нет причины");
    expect(say("Сценарий: не нужен — мелочь")).toContain("нет причины");
    expect(say("Сценарий: e2e/react/lost.spec.ts")).toContain("e2e/react/lost.spec.ts");
    expect(say("Цель: ЦП-99", "Цель")).toContain("ЦП-99");
    expect(say("Сценарий: открыть меню и нажать")).toContain("не называет");
    // Названная цель отвечает и за сценарий; причина и сценарий экрана — только на свой вопрос
    expect(say("Цель: ЦП-01")).toBe("");
    expect(say("Сценарий: ЦП-01", "Цель")).toBe("");
    expect(say("Цель: не нужна — в отчёт добавлена одна строка")).toBeNull();
    expect(say("Сценарий: не нужен — поведение прежнее, правка имён", "Цель")).toBeNull();
    expect(say("Цель: e2e/react/old.spec.ts", "Цель")).toContain("не называет");
  });
});

describe("push в main", () => {
  test("код без сценария останавливает, со сценарием — проходит", () => {
    expect(needs(commit("React: меню", CODE))).toEqual(["Сценарий"]);
    expect(needs(commit("React: меню", CODE, SCENARIO))).toEqual([]);
    expect(needs(commit("Исследование: отчёт"), commit("Прототип 190: меню"))).toEqual([]);
  });

  test("за весь push отвечает коммит без кода консоли, а чужой коммит с кодом — нет", () => {
    expect(needs(commit("React: меню", CODE), commit("Тесты: меню", [], SCENARIO))).toEqual([]);
    expect(
      needs(commit("React: меню", CODE), commit("Тесты: —\n\nСценарий: не нужен — поведение прежнее, правка имён")),
    ).toEqual([]);
    const other = ["webui/src/ui/Dialog.tsx"];
    expect(needs(commit("React: меню", CODE), commit("React: окно", other, SCENARIO))).toEqual(["Сценарий"]);
    // Замечания ревью: следующий коммит правит тот же файл и приносит проверку
    expect(needs(commit("React: меню", CODE), commit("React: меню, ревью", CODE, SCENARIO))).toEqual([]);
  });

  test("переписанная старая проверка годится своему коммиту, но не соседнему", () => {
    expect(needs(commit("React: меню", CODE, [], SCENARIO))).toEqual([]);
    expect(needs(commit("React: меню", CODE), commit("Тесты: тест не мигает", [], [], SCENARIO))).toEqual(["Сценарий"]);
  });

  test("перенос прототипа просит ещё и цель", () => {
    const transfer = "React: из прототипа 190 — меню";
    expect(needs(commit(transfer, CODE))).toEqual(["Сценарий", "Цель"]);
    expect(needs(commit(transfer, CODE, SCENARIO))).toEqual(["Цель"]);
    expect(needs(commit(transfer, CODE, [...SCENARIO, ...GOAL]))).toEqual([]);
    expect(needs(commit(transfer, CODE, GOAL))).toEqual([]);
    expect(needs(commit(`${transfer}\n\nЦель: ЦП-01`, CODE, SCENARIO))).toEqual([]);
    expect(needs(commit(transfer, CODE, SCENARIO), commit("Тесты: цель", [], GOAL))).toEqual([]);
    // В старом сценарии цели поправили подпись — это ещё не цель переноса
    expect(needs(commit(transfer, CODE, SCENARIO, [...SCENARIO, ...GOAL]))).toEqual(["Цель"]);
    // Прототип менял только стили или страницу: код прежний, цель нужна
    expect(needs(commit(transfer))).toEqual(["Цель"]);
  });

  test("хук смотрит только main; удаление ветки — не push", () => {
    const zero = "0".repeat(40);
    expect(pushed("HEAD aaa refs/heads/main bbb\n")).toEqual([{ local: "aaa", remote: "bbb" }]);
    expect(pushed(`HEAD aaa refs/heads/feature bbb\n(delete) ${zero} refs/heads/main bbb\n`)).toEqual([]);
  });
});
