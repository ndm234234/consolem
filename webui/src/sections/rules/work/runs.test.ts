import { describe, expect, test } from "vitest";
import type { RuleFire, RuleFireStepsItem, Unit } from "../../../core/api/gen/contract.schemas";
import { lastTask, outcomeOf, runsOf, stateOf, traceOf, waitingOf } from "./runs";

const step = (path: string, more: Partial<RuleFireStepsItem> = {}): RuleFireStepsItem => ({
  path,
  deviceId: null,
  action: null,
  label: { code: "ctl.runWork", params: { name: path } },
  control: true,
  skip: false,
  state: "ok",
  reason: null,
  note: { code: "runWork.outcome", params: { outcome: "ok" } },
  depth: 0,
  ...more,
});
const loop = (path: string, maxRounds: number, round?: number) =>
  step(path, { label: { code: "ctl.loop", params: { maxRounds } }, note: null, ...(round && { round }) });
const unit = (uid: string, observed: Record<string, unknown>, parentId: string | null = null) =>
  ({ uid, kind: "work.run", parentId, name: uid, status: { observed } }) as unknown as Unit;
const fire = (id: string, at: string, more: Partial<RuleFire> = {}): RuleFire => ({
  id,
  ruleId: "r",
  at,
  by: "work",
  logOnly: false,
  sourceDeviceIds: [],
  events: [],
  checks: [],
  steps: [],
  result: "waiting",
  ...more,
});

test("ход уже идёт, а состояние работы отстало: запуск идёт; «Только журнал» — ждёт", () => {
  const queued = unit("w", { state: "queued" });
  const state = (more: Partial<RuleFire>) => runsOf([queued], [fire("f", "1", { workId: "w", ...more })])[0]?.state;
  expect(state({})).toBe("now");
  expect(state({ logOnly: true })).toBe("wait");
  expect(state({ result: "ok" })).toBe("wait");
});

test("идущий запуск — выше законченных и без хода; повтор действий — отдельный запуск", () => {
  const units = [unit("давний", { state: "running" }), unit("новый", { state: "done", outcome: "ok" })];
  const fires = [
    fire("f1", "2", { workId: "новый", result: "ok" }),
    fire("f2", "3", { workId: "новый", by: "manual", result: "ok" }),
  ];
  expect(runsOf(units, fires).map((r) => [r.id, r.fire?.id])).toEqual([
    ["давний", undefined],
    ["f2", "f2"],
    ["новый", "f1"],
  ]);
});

describe("состояние запуска", () => {
  test.each([
    [{ state: "queued" }, "wait"],
    [{}, "wait"],
    [{ state: "running" }, "now"],
    [{ state: "done", outcome: "ok" }, "ok"],
    [{ state: "done", outcome: "failed" }, "failed"],
    [{ state: "cancelled", outcome: null }, "cancelled"],
  ])("%j → %s", (observed, state) => {
    expect(stateOf(unit("w", observed))).toBe(state);
  });
});

test("список: ждущие сверху, потом новые, запуски без хода — внизу; дочерних работ в нём нет", () => {
  const units = [
    unit("старая", { state: "done", outcome: "ok" }),
    unit("ранний", { state: "done", outcome: "ok" }),
    unit("поздний", { state: "running" }),
    unit("ждёт", { state: "queued" }),
    unit("задание", { state: "running" }, "поздний"),
  ];
  const fires = [
    fire("f1", "2026-12-15T10:00:00Z", { workId: "ранний", result: "ok" }),
    fire("f2", "2026-12-15T11:00:00Z", { workId: "поздний" }),
    fire("f3", "2026-12-15T10:30:00Z", { by: "test", result: "watch" }),
    fire("f4", "2026-12-15T09:00:00Z", { workId: "удалённая", result: "cancelled" }),
  ];
  expect(runsOf(units, fires).map((r) => [r.id, r.state])).toEqual([
    ["ждёт", "wait"],
    ["поздний", "now"],
    ["f3", "ok"],
    ["ранний", "ok"],
    ["удалённая", "cancelled"],
    ["старая", "ok"],
  ]);
});

describe("ход запуска", () => {
  const names = (items: ReturnType<typeof traceOf>): unknown[] =>
    items.map((x) => (x.rounds ? x.rounds.map((r) => [r.n, names(r.items)]) : x.step.path));

  test("тело повтора делится на раунды, ветки внутри раунда — вместе с ним", () => {
    const steps = [
      step("0"),
      loop("1", 3),
      step("1.steps.0", { round: 1 }),
      step("1.steps.0.rejected.0", { round: 1 }),
      step("1.steps.0.rejected", {
        round: 1,
        skip: true,
        label: { code: "branch", params: { control: "runWork", branch: "failed" } },
      }),
      step("1.steps.0", { round: 2 }),
      step("1.onExhausted.0"),
      step("2"),
    ];
    expect(names(traceOf(steps))).toEqual([
      "0",
      [
        [1, ["1.steps.0", "1.steps.0.rejected.0"]],
        [2, ["1.steps.0"]],
      ],
      "1.onExhausted.0",
      "2",
    ]);
  });
  test("раунды вложенного повтора не двигают внешний", () => {
    const steps = [
      loop("0", 2),
      loop("0.steps.0", 5, 1),
      step("0.steps.0.steps.0", { round: 1 }),
      step("0.steps.0.steps.0", { round: 2 }),
      step("0.steps.1", { round: 1 }),
      loop("0.steps.0", 5, 2),
      step("0.steps.0.steps.0", { round: 1 }),
    ];
    const inner = "0.steps.0.steps.0";
    expect(names(traceOf(steps))).toEqual([
      [
        [
          1,
          [
            [
              [1, [inner]],
              [2, [inner]],
            ],
            "0.steps.1",
          ],
        ],
        [2, [[[1, [inner]]]]],
      ],
    ]);
  });
  test("текущее задание и исход", () => {
    const now = step("1", { state: "waiting", note: { code: "runWork.waiting", params: {} } });
    const steps = [step("0"), now];
    expect(waitingOf(fire("f", "", { steps: [loop("0", 2), now] }))).toBe(now);
    expect(outcomeOf(now)).toBeNull();
    expect(outcomeOf(step("0"))).toBe("ok");
    expect(lastTask(traceOf(steps))).toBe(now);
  });
});
