import { describe, expect, test } from "vitest";
import type { RuleLoop, RuleRunWork, RuleStep } from "../../../core/api/gen/contract.schemas";
import {
  canRepeat,
  changeTask,
  intoLoop,
  isEndless,
  loopBeside,
  newLoop,
  NOT_CHOSEN,
  outOfLoop,
  withOutcome,
  worksIn,
  worksUnder,
} from "./flow";
import { lackOf, runTask, staleOf, taskOf, wrongOf } from "./tasks";

const task = (kind: string, on?: RuleRunWork["on"]): RuleRunWork => ({ control: "runWork", kind, ...(on && { on }) });
const loop = (steps: RuleStep[], more: Partial<RuleLoop> = {}): RuleLoop => ({ ...newLoop(steps), ...more });
const next: RuleStep = { control: "continue" };
const end: RuleStep = { control: "break" };
const ask = (yes: RuleStep[], no: RuleStep[] = []): RuleStep => ({
  control: "ask",
  text: "?",
  roleId: null,
  sec: 60,
  default: "no",
  yes,
  no,
});

describe("в повтор и обратно", () => {
  test("без соседнего повтора — новый, с соседним — в его край", () => {
    const steps = [task("a"), task("b")];
    expect(loopBeside(steps, 0)).toBe("new");
    const one = intoLoop(steps, 0);
    expect(one).toEqual([loop([task("a")]), task("b")]);
    expect(loopBeside(one, 1)).toBe("above");
    expect(intoLoop(one, 1)).toEqual([loop([task("a"), task("b")])]);
    expect(intoLoop([task("a"), loop([task("b")])], 0)).toEqual([loop([task("a"), task("b")])]);
  });
  test("наружу: первый — перед повтором, остальные — после, последний забирает повтор", () => {
    const steps = [loop([task("a"), task("b")])];
    expect(outOfLoop(steps, 0, 0)).toEqual([task("a"), loop([task("b")])]);
    expect(outOfLoop(steps, 0, 1)).toEqual([loop([task("a")]), task("b")]);
    expect(outOfLoop([loop([task("a")], { onExhausted: [task("c")] })], 0, 0)).toEqual([task("a")]);
  });
  test("вне повтора переходов раундов нет: ветка из одного перехода пропадает, пустая остаётся", () => {
    const inner = task("a", { ok: [end], rejected: [task("b"), next], failed: [] });
    expect(outOfLoop([loop([inner])], 0, 0)).toEqual([task("a", { rejected: [task("b")], failed: [] })]);
    expect(outOfLoop([loop([ask([end], [task("b", { ok: [next] })])])], 0, 0)).toEqual([ask([], [task("b")])]);
  });
  test("повтора в повторе нет, а ветки не уходят глубже предела", () => {
    const deep = task("a", { ok: [task("b", { ok: [task("c")] })] });
    expect(canRepeat(deep, 0, 3)).toBe(true);
    expect(canRepeat(deep, 1, 3)).toBe(false);
    expect(canRepeat(task("a", { ok: [loop([task("b")])] }), 0, 5)).toBe(false);
    expect(canRepeat(next, 0, 5)).toBe(false);
  });
});

test("вопрос считает задания и действия: повтор, переходы и «не выбрано» — не в счёт", () => {
  expect(worksUnder(task("a", { ok: [loop([task("b"), next]), task("c")], failed: [NOT_CHOSEN] }))).toBe(2);
  expect(worksUnder(task("a"))).toBe(0);
  expect(worksIn([loop([task("b")])])).toBe(1);
});

test("исход: ветку ставят и снимают, остальные остаются", () => {
  const step = withOutcome(task("a", { ok: [end] }), "failed", []);
  expect(step.on).toEqual({ ok: [end], failed: [] });
  expect(withOutcome(step, "ok", undefined).on).toEqual({ failed: [] });
  // Последняя ветка снята — поля нет: иначе план показал бы правку без разницы
  expect(withOutcome(task("a", { ok: [end] }), "ok", undefined)).toEqual(task("a"));
});

test("другое задание: ветки исходов, которых у него нет, уходят с вопросом", () => {
  const step = task("a", { ok: [task("b")], rejected: [task("c"), next] });
  expect(changeTask(step, task("z"), ["ok", "failed"])).toEqual({ step: task("z", { ok: [task("b")] }), lost: 1 });
  expect(changeTask(task("a"), task("z"), ["ok"])).toEqual({ step: task("z"), lost: 0 });
  // Срок остаётся: от полей задания он не зависит
  expect(changeTask({ ...task("a"), timeoutSec: 60 }, task("z"), ["ok"]).step.timeoutSec).toBe(60);
});

describe("задание из объекта core.step/1", () => {
  const judge = taskOf({
    uid: "judge",
    name: "Проверка",
    properties: {
      code: "agt.judge",
      outcomes: ["failed", "ok"],
      timeoutSec: 600,
      paramsSchema: {
        type: "object",
        required: ["spec", "strict", "level"],
        properties: {
          spec: { type: "string", title: "Спецификация" },
          strict: { type: "boolean" },
          level: { type: "integer", minimum: 1, maximum: 3, default: 2 },
          mode: { type: "string", enum: ["a", "b"] },
          files: { type: "array", items: { type: "string", enum: ["x", "y"] } },
          trace: { type: "string", "x-hidden": true },
        },
      },
    },
  });
  test("исходы — по порядку консоли; не объявлены — все четыре, схемы нет — полей нет", () => {
    expect(judge.outcomes).toEqual(["ok", "failed"]);
    const bare = taskOf({ uid: "x", name: "x", properties: {} });
    expect(bare.outcomes).toHaveLength(4);
    expect(bare.fields).toEqual([]);
    expect(bare.timeoutSec).toBeNull();
  });
  test("новый пункт: обязательные с умолчанием и переключатель уже заполнены", () => {
    expect(runTask(judge)).toEqual({ control: "runWork", kind: "judge", params: { strict: false, level: 2 } });
    expect(lackOf(judge, runTask(judge).params).map(([name]) => name)).toEqual(["spec"]);
  });
  test("чего не примет сервер: лишнее поле, не тот тип, вне пределов, не из списка", () => {
    expect(staleOf(judge, { old: 1, spec: "x" })).toEqual(["old"]);
    // Поле, которое форма не рисует, система принимает
    expect(judge.fields.map(([name]) => name)).not.toContain("trace");
    expect(staleOf(judge, { trace: "t" })).toEqual([]);
    expect(wrongOf(judge, { level: 2, mode: "a", strict: true, files: ["x"] })).toBeUndefined();
    for (const bad of [
      { level: 4 },
      { level: 1.5 },
      { level: "2" },
      { mode: "c" },
      { files: "x" },
      { files: ["z"] },
      { strict: "да" },
    ])
      expect(wrongOf(judge, bad)?.[0]).toBe(Object.keys(bad)[0]);
  });
});

test("повтор без выхода: каждый запуск кончится сбоем", () => {
  const judge = task("judge", { rejected: [next] });
  expect(isEndless(loop([task("code"), judge]))).toBe(true);
  // Выход — на любой глубине; «раунды кончились» с веткой — решение человека, сбоя нет
  expect(isEndless(loop([task("judge", { ok: [end] })]))).toBe(false);
  expect(isEndless(loop([ask([end])]))).toBe(false);
  expect(isEndless(loop([judge], { onExhausted: [] }))).toBe(false);
  // Пустой повтор ещё собирают; прочие пункты — не повтор
  expect(isEndless(loop([]))).toBe(false);
  expect(isEndless(judge)).toBe(false);
});
