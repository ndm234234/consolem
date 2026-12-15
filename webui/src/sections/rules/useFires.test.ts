import { expect, test } from "vitest";
import type { RuleFire } from "../../core/api/gen/contract.schemas";
import { doneOf, shownSteps } from "./useFires";

const fire = (...steps: object[]) => ({ steps }) as RuleFire;
const task = (code: string, state: string) => ({ control: true, state, note: { code } });

test("задание — действие запуска, вопрос оператору — нет", () => {
  const ask = { control: true, state: "ok" };
  expect(doneOf(fire(ask, task("runWork.started", "ok")))).toEqual({ ok: 1, all: 1 });
  expect(doneOf(fire({ state: "ok" }, task("runWork.notStarted", "fail")))).toEqual({ ok: 1, all: 2 });
});

test("у задания обычного правила пустых веток исходов нет, у проверки — есть", () => {
  const row = (path: string, more: object) => ({ path, control: true, ...more });
  const branch = (path: string) => row(path, { state: "skip", skip: true });
  const { steps } = fire(
    row("0", { state: "ok", note: { code: "runWork.started" } }),
    ...["0.ok", "0.failed"].map(branch),
    row("1", { state: "ok" }),
    branch("1.no"),
  );
  expect(shownSteps(steps).map((s) => s.path)).toEqual(["0", "1", "1.no"]);
});
