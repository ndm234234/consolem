import { beforeEach, expect, test, vi } from "vitest";
import type { Rule, RuleStep } from "../../../core/api/gen/contract.schemas";
import { emptyRule } from "../../../core/ruleContent";
import {
  callProblem,
  copyScenario,
  createScenario,
  applyScenario,
  canRepeat,
  cancelRun,
  drafts,
  endRun,
  flowProblem,
  hasEmptyLoop,
  hasTodo,
  intoLoop,
  isFresh,
  launch,
  nowOf,
  outOfLoop,
  partsIn,
  rulesOf,
  rulesWith,
  scenarioStep,
  stepsOf,
  taskStep,
  usedBy,
  worksIn,
  type Item,
  type Part,
  type Scenario,
  TODO,
  type Trace,
  type WorkRun,
} from "./data";

// Слова и набор данных прототип берёт из адреса страницы (names.ts)
vi.hoisted(() => vi.stubGlobal("window", { location: { search: "" } }));

const start = drafts.getState();
beforeEach(() => drafts.setState(start, true));

const run = (part: string, on?: Extract<Item, { c: "run" }>["on"]): Item => ({ c: "run", part, ...(on && { on }) });
const scenario = (more: Partial<Scenario> = {}): Scenario => ({
  id: "s",
  name: "Сценарий",
  about: "",
  enabled: true,
  stops: "none",
  maxTimeMin: 60,
  maxTokensK: 100,
  inputs: [],
  items: [run("a")],
  ...more,
});
const part = (id: string, inputs: Part["inputs"] = []) => ({ id, name: `Задание ${id}`, inputs }) as Part;

test("задания находят на любой глубине: ветка исхода, повтор, «раунды кончились», «да» и «нет»", () => {
  const items: Item[] = [
    { c: "loop", max: 3, items: [run("a", { rejected: [run("b")] }), { c: "break" }], out: [run("c")] },
    { c: "ctl", step: { control: "wait", sec: 1 }, yes: [run("d")], no: [run("a")] },
  ];
  expect(partsIn(items)).toEqual(["a", "b", "c", "d"]);
  expect(usedBy("c", [scenario({ items })])).toHaveLength(1);
  // Повтор и переход — не пункты работы
  expect(worksIn(items)).toHaveLength(6);
});

test("повтор без «раунды кончились» читается; пустой повтор находят и в ветке", () => {
  const loop: Item = { c: "loop", max: 2, items: [run("a")] };
  expect(stepsOf([loop])).toHaveLength(1);
  expect(hasEmptyLoop([loop])).toBe(false);
  expect(hasEmptyLoop([run("a", { ok: [{ ...loop, items: [] }] })])).toBe(true);
});

test("правило с заданием: чего не хватает", () => {
  const all = {
    scenarios: [scenario({ enabled: false })],
    parts: [part("a", [{ name: "Ветка", type: "строка", required: true }])],
  };
  expect(callProblem([taskStep("a")], all)).toBe("«Задание a»: не заполнено поле «Ветка»");
  expect(callProblem([taskStep("a", { params: { Ветка: " " } })], all)).not.toBe("");
  expect(callProblem([taskStep("a", { params: { Ветка: "main" } })], all)).toBe("");
  expect(callProblem([taskStep("нет")], all)).toBe("Задания «нет» больше нет");
  expect(callProblem([scenarioStep("s")], all)).toBe("Сценарий «Сценарий» выключен");
});

test("какие правила запускают задание и сценарий — и во вложенной ветке", () => {
  const rule = (id: string, steps: RuleStep[]) => ({ ...emptyRule("manual", id), id, steps }) as unknown as Rule;
  const ask = { control: "ask", yes: [scenarioStep("s")], no: [] } as unknown as RuleStep;
  const rules = [rule("1", [taskStep("a")]), rule("2", [ask])];
  expect(rulesWith("a", rules).map((r) => r.id)).toEqual(["1"]);
  expect(rulesOf("s", rules).map((r) => r.id)).toEqual(["2"]);
});

test("где идёт запуск: раунд и задание во вложенном ходе", () => {
  const trace: Trace[] = [
    { part: "a", state: "ok", time: "" },
    {
      max: 5,
      rounds: [
        [{ part: "b", state: "rejected", time: "" }],
        [{ part: "b", state: "ok", time: "", sub: [{ part: "c", state: "now", time: "" }] }],
      ],
    },
  ];
  expect(nowOf(trace)).toEqual({ part: "c", round: 2, max: 5 });
  expect(nowOf([{ part: "a", state: "ok", time: "" }])).toBeNull();
});

test("новый сценарий один: вторая просьба открывает начатый; копия выключена и без кода", () => {
  const id = createScenario("Новый");
  expect(createScenario("Новый")).toBe(id);
  expect(isFresh(id, drafts.getState())).toBe(true);
  const copied = copyScenario(scenario({ code: "agt.x" }));
  const copy = drafts.getState().created.find((s) => s.id === copied);
  expect(copy).toMatchObject({ enabled: false, code: "", name: "Сценарий (копия)" });
});

test("запуск начинается с первого задания, у повтора — с первого раунда", () => {
  launch(scenario({ items: [{ c: "loop", max: 4, items: [run("b")] }] }), "Фильтр");
  const [begun] = drafts.getState().launched;
  expect(begun).toMatchObject({ subject: "Фильтр", state: "now" });
  expect(nowOf(begun?.trace ?? [])).toEqual({ part: "b", round: 1, max: 4 });
});

test("ход, который система не примет: без работы, ветка без выбора, исход, которого у задания больше нет", () => {
  const parts = [{ ...part("a"), outcomes: ["ok", "failed"] } as Part];
  expect(flowProblem([], parts)).not.toBe("");
  expect(flowProblem([{ c: "ctl", step: { control: "wait", sec: 1 } }], parts)).not.toBe("");
  expect(flowProblem([run("a", { failed: [] })], parts)).toBe("");
  expect(hasTodo([run("a", { failed: [TODO] })])).toBe(true);
  expect(flowProblem([run("a", { failed: [TODO] })], parts)).toContain("не выбрано");
  expect(flowProblem([run("a", { rejected: [] })], parts)).toContain("исхода «отклонено»");
  expect(stepsOf([run("a", { failed: [TODO] })])).toHaveLength(1);
});

test("значение поля, которого у задания больше нет, — замечание", () => {
  const all = { scenarios: [], parts: [part("a")] };
  expect(callProblem([taskStep("a", { params: { Ветка: "main" } })], all)).toBe("«Задание a»: поля «Ветка» больше нет");
});

test("отмена задания: со своей веткой «сбой» запуск идёт дальше, без неё — сбой; отмена запуска — «Отменён»", () => {
  const live = {
    id: "r",
    scenario: "s",
    state: "now",
    trace: [{ part: "a", state: "now", time: "" }],
  } as unknown as WorkRun;
  expect(endRun(live, "task", [run("a")]).state).toBe("failed");
  const next = endRun(live, "task", [run("a", { failed: [run("b")] })]);
  expect(next.state).toBe("now");
  expect(nowOf(next.trace)).toEqual({ part: "b" });
  expect(endRun(next, "run").state).toBe("cancelled");
  // Вторая отмена не стирает первую
  cancelRun("r", "task");
  cancelRun("r", "run");
  expect(drafts.getState().ended["r"]).toEqual(["task", "run"]);
});

test("включённый сценарий начинает запуски, которые его ждали", () => {
  applyScenario("agt.direct-tool", scenario({ id: "agt.direct-tool", enabled: false }));
  expect(drafts.getState().begun).toEqual([]);
  applyScenario("agt.direct-tool", scenario({ id: "agt.direct-tool" }));
  expect(drafts.getState().begun).toEqual(["w-1038"]);
});

test("«В повтор»: соседний повтор или новый; порядок пунктов прежний", () => {
  const one = intoLoop([run("a"), run("b"), run("c")], 1);
  expect(one).toEqual([run("a"), { c: "loop", max: 3, items: [run("b")] }, run("c")]);
  expect(intoLoop(one, 2)).toEqual([run("a"), { c: "loop", max: 3, items: [run("b"), run("c")] }]);
  expect(intoLoop(one, 0)).toEqual([{ c: "loop", max: 3, items: [run("a"), run("b")] }, run("c")]);
});

test("«В повтор» нельзя: повтор, пункт с повтором в ветке, ветки глубже предела", () => {
  const loop = { c: "loop" as const, max: 3, items: [run("a")] };
  expect(canRepeat(run("a"), 0, 5)).toBe(true);
  expect(canRepeat(loop, 0, 5)).toBe(false);
  expect(canRepeat(run("a", { failed: [loop] }), 0, 5)).toBe(false);
  expect(canRepeat(run("a", { failed: [run("b")] }), 0, 2)).toBe(true);
  expect(canRepeat(run("a", { failed: [run("b")] }), 1, 2)).toBe(false);
});

test("«Из повтора»: место, переходы раундов убраны, последний пункт забирает повтор", () => {
  const b = run("b", { ok: [{ c: "break" }], rejected: [{ c: "continue" }], failed: [run("x"), { c: "continue" }] });
  const items = [{ c: "loop" as const, max: 4, items: [run("a"), b] }, run("z")];
  const clean = run("b", { failed: [run("x")] });
  expect(outOfLoop(items, 0, 1)).toEqual([{ c: "loop", max: 4, items: [run("a")] }, clean, run("z")]);
  expect(outOfLoop(items, 0, 0)).toEqual([run("a"), { c: "loop", max: 4, items: [b] }, run("z")]);
  expect(outOfLoop([{ c: "loop", max: 4, items: [b] }, run("z")], 0, 0)).toEqual([clean, run("z")]);
});
