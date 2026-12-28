import { describe, expect, test } from "vitest";
import type { RuleRunWork, RuleStep } from "../../core/api/gen/contract.schemas";
import { markMoved, movedAt } from "./moves";
import { checksAbove, depthOf, edited, landed, listAt, slotOf, stepAt, whyNot, within } from "./stepTree";
import { newLoop, NOT_CHOSEN } from "./work/flow";

const wait = (sec: number): RuleStep => ({ control: "wait", sec });
const ask = (yes: RuleStep[], no: RuleStep[] = []): RuleStep => ({
  control: "ask",
  text: "?",
  roleId: null,
  sec: 60,
  default: "no",
  yes,
  no,
});
const task = (kind: string, on?: RuleRunWork["on"]): RuleRunWork => ({ control: "runWork", kind, ...(on && { on }) });
const next: RuleStep = { control: "continue" };

describe("место и шаг", () => {
  test("путь — список и номер", () => {
    expect(slotOf("2.no.1")).toEqual({ list: "2.no.", index: 1 });
    expect(slotOf("0")).toEqual({ list: "", index: 0 });
    expect(depthOf("2.no.1.yes.")).toBe(2);
  });
  test("шаг и список по пути; пути нет — ничего", () => {
    const steps = [wait(1), ask([wait(2)], [wait(3), wait(4)])];
    expect(stepAt(steps, "1.no.1")).toEqual(wait(4));
    expect(stepAt(steps, "0.no.1")).toBeUndefined();
    expect(listAt(steps, "1.yes.")).toEqual([wait(2)]);
    expect(listAt(steps, "5.yes.")).toEqual([]);
  });
});

describe("вставить, убрать, перенести", () => {
  test("вставить в начало, в середину, в конец и в пустую ветку", () => {
    const put = (list: string, index: number) =>
      edited([wait(1), ask([])], { put: { slot: { list, index }, steps: [wait(9)] } });
    expect(put("", 0)).toEqual([wait(9), wait(1), ask([])]);
    expect(put("", 1)).toEqual([wait(1), wait(9), ask([])]);
    expect(put("", 2)).toEqual([wait(1), ask([]), wait(9)]);
    expect(put("1.yes.", 0)).toEqual([wait(1), ask([wait(9)])]);
  });
  test("нетронутый шаг остаётся тем же объектом", () => {
    const steps = [ask([wait(1)]), wait(2)];
    expect(edited(steps, { drop: "1" })[0]).toBe(steps[0]);
  });
  test("правка в ветке: перенесённый шаг помнит, что его переносили", () => {
    const moved = ask([wait(1)]);
    markMoved(moved);
    const steps = [moved, wait(2)];
    const inner = edited(steps, { put: { slot: { list: "0.yes.", index: 1 }, steps: [wait(3)] } });
    expect(inner[0]).toEqual(ask([wait(1), wait(3)]));
    expect(inner.map(movedAt)).toEqual([movedAt(moved), 0]);
    expect(movedAt(within(steps, "0.yes.", () => [])[0] ?? {})).toBe(movedAt(moved));
  });
  // Все места переноса: шаг не теряется и не двоится, а landed называет, где он теперь
  test("перенос на любое место: шаг один и стоит там, где сказано", () => {
    const moved = wait(7);
    const steps = [wait(1), moved, ask([wait(2)], [ask([wait(3)])]), wait(4)];
    const slots = [
      ...[0, 3, 4].map((index) => ({ list: "", index })),
      ...[0, 1].map((index) => ({ list: "2.yes.", index })),
      ...[0, 1].map((index) => ({ list: "2.no.", index })),
      ...[0, 1].map((index) => ({ list: "2.no.0.yes.", index })),
      { list: "2.no.0.no.", index: 0 },
    ];
    for (const slot of slots) {
      expect(whyNot(steps, "1", slot, 3)).toBeNull();
      const after = edited(steps, { drop: "1", put: { slot, steps: [moved] } });
      expect(stepAt(after, landed("1", slot))).toBe(moved);
      expect(JSON.stringify(after).split('"sec":7').length).toBe(2);
    }
  });
  test("из ветки наружу", () => {
    const steps = [ask([wait(2), wait(3)]), wait(4)];
    const slot = { list: "", index: 1 };
    expect(edited(steps, { drop: "0.yes.0", put: { slot, steps: [wait(2)] } })).toEqual([
      ask([wait(3)]),
      wait(2),
      wait(4),
    ]);
    expect(landed("0.yes.0", slot)).toBe("1");
  });
  test("правка одного списка", () => {
    const steps = [ask([], [wait(1)])];
    expect(within(steps, "0.no.", (l) => [...l, wait(2)])).toEqual([ask([], [wait(1), wait(2)])]);
    expect(within(steps, "3.no.", () => [])).toEqual(steps);
  });
});

describe("куда нельзя", () => {
  const steps = [ask([ask([wait(1)])]), wait(2), task("a", { rejected: [next] }), newLoop([task("b"), next])];
  test.each([
    ["1", { list: "", index: 1 }, "same"],
    ["1", { list: "", index: 2 }, "same"],
    ["0", { list: "0.yes.", index: 0 }, "inside"],
    ["0", { list: "3.steps.", index: 0 }, "deep"],
    ["3.steps.1", { list: "", index: 0 }, "jump"],
    ["3", { list: "3.steps.", index: 0 }, "inside"],
    ["1", { list: "3.steps.", index: 0 }, null],
  ] as const)("%s → %o: %s", (from, slot, why) => {
    expect(whyNot(steps, from, slot, 2)).toBe(why);
  });
  test("повтор в повтор", () => {
    expect(whyNot([newLoop([task("a")]), newLoop([task("b")])], "1", { list: "0.steps.", index: 0 }, 9)).toBe("loop");
  });
});

describe("ветка исхода у сценария", () => {
  test("опустела — «не выбрано», а не «продолжить сценарий»", () => {
    expect(edited([task("a", { rejected: [task("b")] })], { drop: "0.rejected.0" })).toEqual([
      task("a", { rejected: [NOT_CHOSEN] }),
    ]);
  });
  test("убрали единственный переход — ветки нет", () => {
    expect(edited([task("a", { rejected: [next] })], { drop: "0.rejected.0" })).toEqual([task("a")]);
  });
  test("первое задание встаёт вместо «не выбрано»", () => {
    const steps = [task("a", { rejected: [NOT_CHOSEN] })];
    expect(edited(steps, { put: { slot: { list: "0.rejected.", index: 0 }, steps: [task("b")] } })).toEqual([
      task("a", { rejected: [task("b")] }),
    ]);
  });
});

test("проверки над веткой: от них подстановки", () => {
  const check = { control: "check", what: "recorded", yes: [ask([])], no: [] } as unknown as RuleStep;
  expect(checksAbove([check], "0.yes.0.yes.")).toEqual(["recorded"]);
  expect(checksAbove([check], "")).toEqual([]);
});
