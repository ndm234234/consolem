import { expect, test } from "vitest";
import type { RuleFireStepsItem } from "../../../core/api/gen/contract.schemas";
import { fireTree, type FireSay } from "./fromFire";
import type { Item, Node } from "./types";

const say: FireSay = {
  label: (s) => (s.label?.params["text"] as string | undefined) ?? "",
  device: (s) => s.deviceId ?? "",
  why: (s) => s.reason?.code ?? "",
  state: (s) => s,
  letter: (b) => (b === "yes" ? "А" : "Б"),
  branch: (path, control, key) => `${path}:${control ?? "?"}:${key}`,
  round: (n) => `раунд ${n}`,
  words: { chain: "цепочка", skipped: "пропущена", nothing: "ничего" },
};
const step = (path: string, text: string, more: Partial<RuleFireStepsItem> = {}): RuleFireStepsItem => ({
  path,
  deviceId: null,
  action: null,
  label: { code: "x", params: { text } },
  control: false,
  skip: false,
  state: "ok",
  reason: null,
  note: null,
  depth: 0,
  ...more,
});
const skipped = (path: string, control: string, branch: string) =>
  step(path, "", { control: true, skip: true, state: "skip", label: { code: "branch", params: { control, branch } } });
const node = (x: Item | undefined) => x as Node;

test("ветки — из записи; запущенное правило — в той же ветке, следом за своим шагом", () => {
  const tree = fireTree(
    [
      step("0", "Вопрос", { control: true }),
      step("0.yes.0", "Запустить правило"),
      step("", "Шаг того правила"),
      skipped("0.no", "ask", "no"),
      step("1", "Письмо"),
    ],
    say,
  );
  expect(tree.map((x) => node(x).text)).toEqual(["Вопрос", "Письмо"]);
  const [yes, no] = node(tree[0]).exits ?? [];
  expect(yes?.label).toBe("0:ask:yes");
  expect(yes?.list).toMatchObject([
    { num: "1А.1", text: "Запустить правило" },
    { head: "цепочка", list: [{ text: "Шаг того правила" }] },
  ]);
  expect(no).toMatchObject({ look: "skip", text: "пропущена" });
});

test("ветка без действий строк не пишет: она — рядом с пропущенной, «да» — первой", () => {
  const [only] = fireTree([step("0", "Проверка", { control: true }), skipped("0.no", "check", "no")], say);
  expect(node(only).exits).toMatchObject([
    { key: "yes", text: "ничего" },
    { key: "no", look: "skip" },
  ]);
});

test("один шаг над двумя устройствами — один узел; отказ важнее", () => {
  const gone = { code: "offline", params: {} };
  const tree = fireTree(
    [step("0", "Запись", { deviceId: "К1" }), step("0", "Запись", { deviceId: "К2", state: "fail", reason: gone })],
    say,
  );
  expect(tree).toMatchObject([
    {
      text: "Запись",
      look: "fail",
      lines: [
        { text: "К1", bad: false },
        { text: "К2 — offline", bad: true },
      ],
    },
  ]);
});

test("раунд с двумя устройствами: сбой одного виден, пока раунд последний", () => {
  const rows = (...states: [number, RuleFireStepsItem["state"]][]) =>
    fireTree(
      [
        step("0", "Повторять", { control: true }),
        ...states.map(([round, state]) => step("0.steps.0", "Включить", { deviceId: "К1", round, state })),
      ],
      say,
    );
  const look = (tree: Item[]) => node(node(tree[0]).exits?.[0]?.list?.[0]).look;
  expect(look(rows([1, "fail"], [1, "ok"]))).toBe("fail");
  expect(look(rows([1, "fail"], [1, "ok"], [2, "ok"], [2, "ok"]))).toBe("ok");
});

test("раунды цикла сценария: один узел, раунды строками, номер — как в списке", () => {
  const tree = fireTree(
    [
      step("0", "Повторять", { control: true }),
      step("0.steps.0", "Работа", { control: true, round: 1 }),
      step("0.steps.0", "Работа", { control: true, round: 2, state: "waiting" }),
    ],
    say,
  );
  // Состояние узла — от последнего раунда
  expect(node(node(tree[0]).exits?.[0]?.list?.[0])).toMatchObject({ look: "waiting", state: { look: "waiting" } });
  expect(node(tree[0]).exits).toMatchObject([
    { key: "steps", list: [{ num: "1.1", lines: [{ text: "раунд 1 — Работа" }, { text: "раунд 2 — Работа" }] }] },
  ]);
});
