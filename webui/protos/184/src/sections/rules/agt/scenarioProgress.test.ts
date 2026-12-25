import { describe, expect, it } from "vitest";
import type { Rule, Unit } from "../../../core/api/gen/contract.schemas";
import { buildScenarioProgress, type ScenarioStepLabels } from "./scenarioProgress";
import type { AgtWork } from "./types";

const LABELS: ScenarioStepLabels = {
  loop: (label, max) => `${label} (до ${max}×)`,
  parallel: (label) => `Параллельно: ${label}`,
  generic: (n) => `Шаг ${n}`,
};

function makeUnit(uid: string, name: string, kind: string, properties: Record<string, unknown>): Unit {
  return {
    uid,
    name,
    kind,
    properties,
    capabilities: [],
    origin: { system: "w2c", subsystem: "job" },
    status: { link: "online", observed: {} },
  } as unknown as Unit;
}

const TASKS: Unit[] = [
  makeUnit("job-task-sdlc-fix-bug", "Исправить баг", "job.task", {
    code: "sdlc.fix-bug",
    scenarioId: "3",
  }),
];

const STEP_DEFS: Unit[] = [
  makeUnit("job-step-ai-bug-diagnose", "Диагностика и фикс бага", "job.step", { code: "ai.bug-diagnose" }),
  makeUnit("job-step-sdlc-judge-gate", "Суд и мутационный gate", "job.step", { code: "sdlc.judge-gate" }),
  makeUnit("job-step-ai-code-review", "Ревью кода", "job.step", { code: "ai.code-review" }),
  makeUnit("job-step-sdlc-smoke-j", "Smoke-J на временном стенде", "job.step", { code: "sdlc.smoke-j" }),
  makeUnit("job-step-sdlc-apply-live", "Выкатка в live с подтверждением", "job.step", { code: "sdlc.apply-live" }),
];

const FIX_BUG_RULE = {
  id: "3",
  name: "Исправить баг",
  enabled: true,
  logOnly: false,
  logOnlySince: null,
  start: "work",
  runMode: "always",
  operatorMenu: false,
  ratePerMinute: 6,
  windowSec: 0,
  runAt: null,
  repeat: "skip",
  triggers: [],
  conditions: [],
  owner: "",
  purpose: "",
  serverId: null,
  steps: [
    { control: "runWork", kind: "job-step-ai-bug-diagnose", stepId: "bug-work" },
    {
      control: "loop",
      maxRounds: 3,
      steps: [
        { control: "runWork", kind: "job-step-sdlc-judge-gate", stepId: "judge-gate" },
        { control: "runWork", kind: "job-step-ai-bug-diagnose", stepId: "bug-work-retry" },
      ],
      onExhausted: [
        {
          control: "parallel",
          steps: [
            { control: "runWork", kind: "job-step-ai-code-review", stepId: "rev-claude" },
            { control: "runWork", kind: "job-step-ai-code-review", stepId: "rev-gemini" },
          ],
        },
      ],
    },
    { control: "runWork", kind: "job-step-sdlc-smoke-j", stepId: "smoke-j" },
    { control: "runWork", kind: "job-step-sdlc-apply-live", stepId: "apply-live" },
  ],
} as unknown as Rule;

describe("buildScenarioProgress", () => {
  it("expands a 4-step scenario when only step 1 has started", () => {
    const work: AgtWork = {
      uid: "job.works:w-7",
      id: "w-7",
      name: "Баг хранилища",
      kind: "sdlc.fix-bug",
      state: "running",
      steps: [
        {
          uid: "job.works:w-8",
          id: "w-8",
          name: "Диагностика и фикс бага",
          kind: "ai.bug-diagnose",
          state: "running",
          now: "Активная попытка: w-8-a1",
        },
      ],
    };

    const progress = buildScenarioProgress(work, [FIX_BUG_RULE], TASKS, STEP_DEFS, LABELS);
    expect(progress.scenarioName).toBe("Исправить баг");
    expect(progress.total).toBe(4);
    expect(progress.currentIndex).toBe(1);
    expect(progress.completed).toBe(0);
    expect(progress.slots.map((s) => s.state)).toEqual(["running", "planned", "planned", "planned"]);
    expect(progress.slots.map((s) => s.name)).toEqual([
      "Диагностика и фикс бага",
      "Суд и мутационный gate ↔ Диагностика и фикс бага (до 3×)",
      "Smoke-J на временном стенде",
      "Выкатка в live с подтверждением",
    ]);
    expect(progress.slots[0]?.runs).toHaveLength(1);
    expect(progress.slots[1]?.isPlanned).toBe(true);
  });

  it("groups loop rounds under step 2 and advances to step 3", () => {
    const work: AgtWork = {
      uid: "job.works:w-7",
      id: "w-7",
      name: "Баг хранилища",
      kind: "sdlc.fix-bug",
      state: "running",
      steps: [
        { uid: "w-8", id: "w-8", name: "Диагностика и фикс бага", kind: "ai.bug-diagnose", state: "done" },
        { uid: "w-9", id: "w-9", name: "Суд и мутационный gate", kind: "sdlc.judge-gate", state: "rejected" },
        { uid: "w-10", id: "w-10", name: "Диагностика и фикс бага", kind: "ai.bug-diagnose", state: "done" },
        { uid: "w-11", id: "w-11", name: "Суд и мутационный gate", kind: "sdlc.judge-gate", state: "done" },
        { uid: "w-12", id: "w-12", name: "Smoke-J на временном стенде", kind: "sdlc.smoke-j", state: "running" },
      ],
    };

    const progress = buildScenarioProgress(work, [FIX_BUG_RULE], TASKS, STEP_DEFS, LABELS);
    expect(progress.total).toBe(4);
    expect(progress.completed).toBe(2);
    expect(progress.currentIndex).toBe(3);
    expect(progress.slots.map((s) => s.state)).toEqual(["done", "done", "running", "planned"]);
    expect(progress.slots[1]?.runs.map((r) => r.id)).toEqual(["w-9", "w-10", "w-11"]);
    expect(progress.slots[2]?.runs.map((r) => r.id)).toEqual(["w-12"]);
  });

  it("marks unreached steps as skipped when parent work is closed", () => {
    const work: AgtWork = {
      uid: "job.works:w-5",
      id: "w-5",
      name: "Упавшая попытка",
      kind: "sdlc.fix-bug",
      state: "done",
      summary: "Ошибка шага: child_failed",
      steps: [{ uid: "w-6", id: "w-6", name: "Диагностика и фикс бага", kind: "ai.bug-diagnose", state: "rejected" }],
    };

    const progress = buildScenarioProgress(work, [FIX_BUG_RULE], TASKS, STEP_DEFS, LABELS);
    expect(progress.total).toBe(4);
    expect(progress.slots.map((s) => s.state)).toEqual(["rejected", "skipped", "skipped", "skipped"]);
  });
});
