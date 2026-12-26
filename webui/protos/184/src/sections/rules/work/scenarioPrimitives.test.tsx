import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { IntlProvider } from "react-intl";
import { describe, expect, test, vi } from "vitest";
import type { Reference, RuleContent, RuleRunWork, RuleStep } from "../../../core/api/gen/contract.schemas";
import agtRu from "../../../core/i18n/agt184.ru.json";
import { SystemPart } from "../../../core/kinds/SystemProvider";
import { buildSystem } from "../../../core/kinds/system";
import type { FieldSchema } from "../../../form/schema";
import ru from "../../../../lang/ru.json";
import { buildAiModelOptions, formatAiModelLabel } from "../agt/api";
import type { AiAccount } from "../agt/types";
import { optionId } from "../editor/StepKind";
import { allSteps, branchesOf, emptyRule } from "../model";
import type { RuleWords } from "../words";
import { CallFields } from "./CallFields";
import { itemProblems, ruleProblem } from "../check/problem";
import type { Tools } from "../check/tools";
import { ruleScheme } from "../scheme/fromRule";
import { measureResumeArrows, ResumeArrowsOverlay, Scheme } from "../scheme/Scheme";
import { FlowList } from "./FlowList";
import { LaunchEditor } from "./LaunchFields";
import { ParamFields } from "./ParamFields";
import { defaultTaskParamsSchema, hasAiModelInParams, OWN } from "./useWorkForm";
import {
  appendPureReturnStep,
  appendResumeStep,
  appendReturnStep,
  asExtendedLoop,
  asExtendedRunWork,
  asReturnStep,
  asRuleStep,
  canRepeat,
  changeTask,
  collectReturnTargets,
  collectRunWorkIndex,
  externalLinkTarget,
  externalReturnTarget,
  isLoop,
  isParallel,
  isReturnStep,
  makePureReturnStep,
  makeResumeStep,
  makeReturnStep,
  newLoop,
  newParallel,
  NOT_CHOSEN,
  priorReturnTargetsAt,
  priorStepsAt,
  priorStepsFor,
  replaceStepWithPureReturn,
  replaceStepWithResume,
  replaceStepWithReturn,
  RETURN_START_OPTION_ID,
  RETURN_START_TARGET,
  withOutcome,
  withoutRounds,
  worksIn,
  worksUnder,
  type ExtendedLoop,
  type ExtendedRunWork,
} from "./flow";
import type { Task, Tasks } from "./tasks";

vi.mock("../../../core/nav/nav", () => ({
  nav: { getState: () => ({ place: { app: "rules" }, go: () => undefined }) },
  useNav: () => () => undefined,
}));
vi.mock("../view", () => ({
  usePage: () => ({ open: () => undefined }),
  useView: () => null,
}));

const MESSAGES: Record<string, string> = { ...ru, ...agtRu };

function makeTask(uid: string, name: string, fields: Task["fields"] = [], required: string[] = []): Task {
  return {
    uid,
    name,
    code: `agt.${uid}`,
    outcomes: ["ok", "rejected", "failed"],
    timeoutSec: 600,
    fields,
    all: fields,
    required,
  };
}

function makeAccount(partial: Partial<AiAccount> & Pick<AiAccount, "name" | "enabled" | "allowed_models">): AiAccount {
  return {
    vendor: "openai",
    kind: "oauth_cli",
    engine: "codex",
    holder: "pilot",
    plan: "pro",
    auth_method: "profile",
    auth_username: "",
    has_secret: false,
    has_password: false,
    drain: false,
    max_concurrent: 1,
    priority: 10,
    cooldown_sec: 300,
    default_model: partial.allowed_models[0] ?? "",
    base_url: "",
    proxy_url: "",
    server: "",
    profile_dir: "",
    worker_labels: [],
    daily_token_limit: 0,
    monthly_token_limit: 0,
    monthly_budget_usd: 0,
    state: partial.enabled ? "ready" : "disabled",
    in_flight: 0,
    quota_remaining: -1,
    last_error: "",
    ...partial,
  };
}

const taskStep = (kind: string, extra: Partial<ExtendedRunWork> = {}): RuleRunWork => {
  const step: ExtendedRunWork = { control: "runWork", kind, ...extra };
  return step;
};

const LETTERS: Record<string, string> = {
  yes: "А",
  no: "Б",
  ok: "а",
  rejected: "б",
  stagnation: "в",
  failed: "г",
  onExhausted: "к",
  onMaxReturns: "п",
};

const branchLetter = (b: string) => LETTERS[b] ?? b;

describe("flow helpers for parallel & resumeFromStep", () => {
  test("isParallel, newParallel, branchesOf, allSteps, worksUnder, worksIn", () => {
    const t1 = taskStep("rev-a");
    const t2 = taskStep("rev-b");
    const par = newParallel([t1, t2]);
    expect(par).toEqual({ control: "parallel", steps: [t1, t2] });
    expect(isParallel(par)).toBe(true);
    expect(isParallel(t1)).toBe(false);
    expect(isParallel(newLoop([t1]))).toBe(false);

    const asStep = asRuleStep(par);
    expect(branchesOf(asStep)).toEqual([["steps", [t1, t2]]]);
    expect(allSteps([asStep])).toEqual([asStep, t1, t2]);
    expect(worksUnder(asStep)).toBe(2);
    expect(worksIn([asStep, NOT_CHOSEN])).toBe(2);
    expect(worksUnder(asRuleStep(newParallel([])))).toBe(0);
  });

  test("canRepeat и withoutRounds учитывают parallel", () => {
    const simplePar = asRuleStep(newParallel([taskStep("rev-a")]));
    expect(canRepeat(simplePar, 0, 2)).toBe(true);
    expect(canRepeat(simplePar, 1, 2)).toBe(false);

    const t1 = taskStep("rev-a", { on: { ok: [{ control: "break" }] } });
    const parWithOn = asRuleStep(newParallel([t1]));
    expect(canRepeat(parWithOn, 0, 2)).toBe(false);
    expect(canRepeat(parWithOn, 0, 3)).toBe(true);
    expect(withoutRounds(parWithOn)).toEqual({ control: "parallel", steps: [taskStep("rev-a")] });
  });

  test("changeTask сохраняет stepId и timeoutSec, но снимает resumeFromStep при выборе обычного задания", () => {
    const prev = taskStep("a", {
      stepId: "step-1",
      resumeFromStep: "step-0",
      timeoutSec: 120,
    });
    const toRegular = changeTask(prev, taskStep("b"), ["ok", "failed"]);
    expect(asExtendedRunWork(toRegular.step)).toEqual({
      control: "runWork",
      kind: "b",
      stepId: "step-1",
      timeoutSec: 120,
    });

    const toResumed = changeTask(prev, taskStep("c", { resumeFromStep: "step-2" }), ["ok", "failed"]);
    expect(asExtendedRunWork(toResumed.step)).toEqual({
      control: "runWork",
      kind: "c",
      stepId: "step-1",
      resumeFromStep: "step-2",
      timeoutSec: 120,
    });
  });

  test("optionId возвращает g:<returnToStep>, r:<resumeFromStep> и w:<kind>, а changeTask/makeReturnStep корректно переключают возврат", () => {
    expect(optionId(taskStep("adr"))).toBe("w:adr");
    expect(optionId(taskStep("adr", { resumeFromStep: "step-1" }))).toBe("r:step-1");
    expect(optionId(taskStep("adr", { returnToStep: "step-1" }))).toBe("g:step-1");
    expect(optionId(taskStep("impl", { stepId: "code-implement", resumeFromStep: "code-implement" }))).toBe("w:impl");
    expect(optionId(taskStep("impl", { stepId: "code-implement", returnToStep: "code-implement" }))).toBe("w:impl");
    expect(externalReturnTarget(taskStep("adr", { returnToStep: "step-1" }))).toBe("step-1");
    expect(externalLinkTarget(taskStep("adr", { returnToStep: "step-1" }))).toBe("step-1");
    expect(externalLinkTarget(taskStep("adr", { resumeFromStep: "step-2" }))).toBe("step-2");

    const fromResume = taskStep("a", { stepId: "step-3", resumeFromStep: "step-1", timeoutSec: 90 });
    const toReturn = changeTask(fromResume, taskStep("b", { returnToStep: "step-1" }), ["ok", "failed"]);
    expect(asExtendedRunWork(toReturn.step)).toEqual({
      control: "runWork",
      kind: "b",
      stepId: "step-3",
      returnToStep: "step-1",
      timeoutSec: 90,
    });
    const toRegular = changeTask(toReturn.step, taskStep("c"), ["ok", "failed"]);
    expect(asExtendedRunWork(toRegular.step)).toEqual({
      control: "runWork",
      kind: "c",
      stepId: "step-3",
      timeoutSec: 90,
    });
  });

  test("priorStepsFor и priorStepsAt исключают параллельных соседей и поддерживают позицию вставки", () => {
    const s1 = taskStep("adr");
    const s2a = taskStep("rev-a");
    const s2b = taskStep("rev-b");
    const s3 = taskStep("fix");
    const steps: RuleStep[] = [s1, asRuleStep(newParallel([s2a, s2b])), s3];
    const names: Record<string, string> = {
      adr: "Написание ADR",
      "rev-a": "Ревью A",
      "rev-b": "Ревью B",
      fix: "Доработка ADR",
    };
    const index = collectRunWorkIndex(steps, (s) => names[s.kind] ?? s.kind, branchLetter);

    expect(priorStepsFor(index, s1)).toEqual([]);
    expect(priorStepsFor(index, s2a).map((p) => p.label)).toEqual(["1. Написание ADR"]);
    expect(priorStepsFor(index, s2b).map((p) => p.label)).toEqual(["1. Написание ADR"]);
    expect(priorStepsFor(index, s3).map((p) => p.label)).toEqual(["1. Написание ADR", "2.1. Ревью A", "2.2. Ревью B"]);

    // Позиция вставки в конец корня (после s3) видит все 4 шага
    expect(priorStepsAt(steps, index, "", steps.length, branchLetter).map((p) => p.label)).toEqual([
      "1. Написание ADR",
      "2.1. Ревью A",
      "2.2. Ревью B",
      "3. Доработка ADR",
    ]);
    // Позиция вставки в конец parallel-блока видит только s1 (не параллельных соседей 2.1 и 2.2)
    expect(priorStepsAt(steps, index, "2.", 2, branchLetter).map((p) => p.label)).toEqual(["1. Написание ADR"]);
  });

  test("appendResumeStep и replaceStepWithResume атомарно материализуют stepId и сохраняют prompt при замене", () => {
    const s1 = taskStep("adr");
    const s2 = taskStep("fix", {
      params: {
        prompt: "Учти замечания ревью",
        ai_model: "account:codex-pilot:gpt-5.4",
        git_repos: ["repo/main"],
      },
    });
    const root: RuleStep[] = [s1, newLoop([s2])];
    const index = collectRunWorkIndex(root, (s) => (s.kind === "adr" ? "Написание ADR" : "Доработка"), branchLetter);

    // Замена существующего шага s2 на продолжение s1
    const priors = priorStepsFor(index, s2);
    expect(priors).toHaveLength(1);
    const chosen = priors[0];
    if (!chosen) throw new Error("expected prior step");
    expect(chosen.stepId).toBe("step-1");
    expect(chosen.hasStepId).toBe(false);

    const resumed = makeResumeStep(chosen, s2);
    expect(asExtendedRunWork(resumed)).toEqual({
      control: "runWork",
      kind: "adr",
      resumeFromStep: "step-1",
      params: { prompt: "Учти замечания ревью" },
    });

    const replaced = replaceStepWithResume(root, s2, chosen, resumed);
    expect(asExtendedRunWork(replaced[0] as RuleRunWork).stepId).toBe("step-1");
    const replacedLoop = replaced[1];
    expect(replacedLoop && isLoop(replacedLoop)).toBe(true);
    if (replacedLoop && isLoop(replacedLoop)) {
      expect(asExtendedRunWork(replacedLoop.steps[0] as RuleRunWork)).toEqual({
        control: "runWork",
        kind: "adr",
        resumeFromStep: "step-1",
        params: { prompt: "Учти замечания ревью" },
      });
    }

    // makeReturnStep, replaceStepWithReturn и appendReturnStep работают аналогично с returnToStep и выставляют maxReturns: 3
    const returned = makeReturnStep(chosen, s2);
    expect(asExtendedRunWork(returned)).toEqual({
      control: "runWork",
      kind: "adr",
      returnToStep: "step-1",
      maxReturns: 3,
      params: { prompt: "Учти замечания ревью" },
    });
    const replacedRet = replaceStepWithReturn(root, s2, chosen, returned);
    expect(asExtendedRunWork(replacedRet[0] as RuleRunWork).stepId).toBe("step-1");
    const retLoop = replacedRet[1];
    expect(retLoop && isLoop(retLoop)).toBe(true);
    if (retLoop && isLoop(retLoop)) {
      expect(asExtendedRunWork(retLoop.steps[0] as RuleRunWork)).toEqual({
        control: "runWork",
        kind: "adr",
        returnToStep: "step-1",
        maxReturns: 3,
        params: { prompt: "Учти замечания ревью" },
      });
    }
    const appendedRet = appendReturnStep(root, "2.", chosen, branchLetter);
    expect(asExtendedRunWork(appendedRet.steps[0] as RuleRunWork).stepId).toBe("step-1");
    expect(asExtendedRunWork(appendedRet.added)).toEqual({
      control: "runWork",
      kind: "adr",
      returnToStep: "step-1",
      maxReturns: 3,
    });

    // Добавление нового шага продолжения s1 в конец цикла атомарно ставит stepId на s1
    const addPriors = priorStepsAt(root, index, "2.", 1, branchLetter);
    const firstPrior = addPriors[0];
    if (!firstPrior) throw new Error("expected insert prior step");
    const appended = appendResumeStep(root, "2.", firstPrior, branchLetter);
    expect(asExtendedRunWork(appended.steps[0] as RuleRunWork).stepId).toBe("step-1");
    const loopAfter = appended.steps[1];
    expect(loopAfter && isLoop(loopAfter)).toBe(true);
    if (loopAfter && isLoop(loopAfter)) {
      expect(loopAfter.steps).toHaveLength(2);
      expect(asExtendedRunWork(loopAfter.steps[1] as RuleRunWork)).toEqual({
        control: "runWork",
        kind: "adr",
        resumeFromStep: "step-1",
      });
    }
  });

  test("buildAiModelOptions берёт строго allowed_models включённых учёток", () => {
    const accounts: AiAccount[] = [
      makeAccount({
        name: "codex-pilot",
        enabled: true,
        allowed_models: ["gpt-5.4", "gpt-5.3"],
        available_models: ["gpt-5.4", "gpt-5.3", "disallowed-model"],
      }),
      makeAccount({
        name: "disabled-acc",
        enabled: false,
        allowed_models: ["claude-opus-4-6"],
      }),
    ];
    expect(buildAiModelOptions(accounts)).toEqual([
      {
        value: "account:codex-pilot:gpt-5.4",
        label: "codex-pilot · gpt-5.4",
        accountName: "codex-pilot",
        model: "gpt-5.4",
      },
      {
        value: "account:codex-pilot:gpt-5.3",
        label: "codex-pilot · gpt-5.3",
        accountName: "codex-pilot",
        model: "gpt-5.3",
      },
    ]);
    expect(formatAiModelLabel("account:codex-pilot:gpt-5.4", accounts)).toBe("codex-pilot · gpt-5.4");
  });
});

describe("ParamFields, LaunchEditor, CallFields & FlowList rendering", () => {
  const accounts: AiAccount[] = [
    makeAccount({ name: "codex-pilot", enabled: true, allowed_models: ["gpt-5.4"] }),
    makeAccount({ name: "claude-pro", enabled: true, allowed_models: ["claude-opus-4-6"] }),
    makeAccount({ name: "off-acc", enabled: false, allowed_models: ["hidden-model"] }),
  ];

  const reference: Pick<Reference, "capabilities" | "limits" | "ruleControls" | "ruleFields"> = {
    capabilities: { operations: ["listRules", "putRule"], features: [], sections: [] },
    limits: { pageMax: 100, idsMax: 100, selectMax: 50, watchMax: 100, scanPartsMax: 10, ruleDepth: 2 },
    ruleControls: [
      { control: "runWork", branches: ["ok", "rejected", "failed"] },
      { control: "loop", branches: ["steps", "onExhausted"] },
      { control: "parallel", branches: ["steps"] },
      { control: "continue", branches: [] },
      { control: "break", branches: [] },
    ],
    ruleFields: [],
  };
  const system = buildSystem(reference, { items: [], layouts: [] });

  function renderWithProviders(node: ReactNode): string {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    qc.setQueryData(["agt", "ai-accounts"], accounts);
    return renderToStaticMarkup(
      <QueryClientProvider client={qc}>
        <IntlProvider locale="ru" messages={MESSAGES}>
          <SystemPart system={system}>{node}</SystemPart>
        </IntlProvider>
      </QueryClientProvider>,
    );
  }

  test("ParamFields рисует чипы одиночного выбора (.sf-multi) для x-ui-source: ai_models (string) и список select с «+ Добавить» для array", () => {
    const aiModelSchema = {
      type: "string",
      title: "Модель ИИ",
      "x-ui-source": "ai_models",
    } as FieldSchema;
    const aiModelsSchema = {
      type: "array",
      title: "Модели ревью",
      items: { type: "string" },
      "x-ui-source": "ai_models",
    } as FieldSchema;
    const task = makeTask("review", "Ревью", [
      ["ai_model", aiModelSchema],
      ["review_models", aiModelsSchema],
    ]);

    const html = renderWithProviders(
      <ParamFields
        task={task}
        params={{
          ai_model: "account:claude-pro:claude-opus-4-6",
          review_models: ["account:codex-pilot:gpt-5.4"],
        }}
        onChange={() => undefined}
      />,
    );

    expect(html).toContain("Модель ИИ");
    expect(html).toContain('class="sf-multi"');
    expect(html).toContain('role="radiogroup"');
    expect(html).toContain("По настройке задания");
    expect(html).toContain("account:codex-pilot:gpt-5.4");
    expect(html).toContain("codex-pilot · gpt-5.4");
    expect(html).toContain("claude-pro · claude-opus-4-6");
    expect(html).not.toContain("hidden-model");
    expect(html).toContain("Модели ревью");
    expect(html).toContain("agt-ai-models-list");
    expect(html).toContain("Добавить");
  });

  test("LaunchEditor предлагает тип «Модель ИИ» (ai_model) и распознаёт x-ui-source: ai_models", () => {
    const html = renderWithProviders(
      <LaunchEditor
        value={{
          type: "object",
          properties: {
            ai_model: {
              type: "string",
              title: "Модель ИИ",
              "x-ui-source": "ai_models",
            },
          },
        }}
        empty="Пусто"
        hint="Подсказка"
        onChange={() => undefined}
      />,
    );
    expect(html).toContain('<option value="ai_model" selected="">Модель ИИ</option>');
    expect(html).toContain('class="sf-multi"');
    expect(html).toContain('role="radiogroup"');
    expect(html).toContain("codex-pilot · gpt-5.4");
    expect(html).not.toContain("hidden-model");
  });

  test("CallFields НЕ рисует захардкоженные Модель ИИ / Продолжить сессию шага и скрывает ai_model/git_repos на шаге продолжения", () => {
    // Задание БЕЗ ai_model в paramsSchema — только prompt и timeout_sec
    const plainTask = makeTask("plain", "Обычное задание", [
      ["prompt", { type: "string", title: "Запрос", "x-ui-widget": "textarea" }],
      ["timeout_sec", { type: "integer", title: "Время попытки (с)" }],
    ]);
    const htmlPlain = renderWithProviders(
      <CallFields step={taskStep("plain")} task={plainTask} defaultOpen onChange={() => undefined} />,
    );
    expect(htmlPlain).toContain("Параметры (2)");
    expect(htmlPlain).toContain("Запрос");
    expect(htmlPlain).not.toContain("Модель ИИ");
    expect(htmlPlain).not.toContain("Продолжить сессию шага");

    // Задание С ai_model, git_repos, prompt и timeout_sec
    const cliTask = makeTask("adr", "Написание ADR", [
      ["ai_model", { type: "string", title: "Модель ИИ", "x-ui-source": "ai_models" } as FieldSchema],
      [
        "git_repos",
        { type: "array", items: { type: "string" }, title: "Репозитории", "x-ui-source": "git_repos" } as FieldSchema,
      ],
      ["prompt", { type: "string", title: "Запрос", "x-ui-widget": "textarea" }],
      ["timeout_sec", { type: "integer", title: "Время попытки (с)" }],
    ]);

    // На обычном шаге видны все 4 поля схемы
    const htmlNormal = renderWithProviders(
      <CallFields
        step={taskStep("adr", { params: { ai_model: "account:codex-pilot:gpt-5.4" } })}
        task={cliTask}
        defaultOpen
        onChange={() => undefined}
      />,
    );
    expect(htmlNormal).toContain("Параметры: 1/4");
    expect(htmlNormal).toContain("Модель ИИ");
    expect(htmlNormal).toContain("Репозитории");
    expect(htmlNormal).toContain("Запрос");
    expect(htmlNormal).not.toContain("Продолжить сессию шага");

    // На шаге продолжения ai_model и git_repos скрыты — остаются только Запрос и Время попытки
    const htmlResumed = renderWithProviders(
      <CallFields
        step={taskStep("adr", { resumeFromStep: "step-1", params: { prompt: "Исправь замечания" } })}
        task={cliTask}
        defaultOpen
        onChange={() => undefined}
      />,
    );
    expect(htmlResumed).toContain("Параметры: 1/2");
    expect(htmlResumed).toContain("Запрос");
    expect(htmlResumed).toContain("Время попытки (с)");
    expect(htmlResumed).not.toContain("Модель ИИ");
    expect(htmlResumed).not.toContain("Репозитории");

    // На шаге возврата (returnToStep) ai_model и git_repos тоже скрыты
    const htmlReturned = renderWithProviders(
      <CallFields
        step={taskStep("adr", { returnToStep: "step-1", params: { prompt: "Почини и вернись на проверку" } })}
        task={cliTask}
        defaultOpen
        onChange={() => undefined}
      />,
    );
    expect(htmlReturned).toContain("Параметры: 1/2");
    expect(htmlReturned).toContain("Запрос");
    expect(htmlReturned).toContain("Время попытки (с)");
    expect(htmlReturned).not.toContain("Модель ИИ");
    expect(htmlReturned).not.toContain("Репозитории");
  });

  test("FlowList рисует parallel, группу «Продолжить сессию» в селекторе шагов, выбранный r:step-1 без дубля-бейджа и бейдж модели из params.ai_model", () => {
    const tAdr = makeTask("adr", "Написание ADR", [
      ["ai_model", { type: "string", title: "Модель ИИ", "x-ui-source": "ai_models" } as FieldSchema],
      [
        "git_repos",
        { type: "array", items: { type: "string" }, title: "Репозитории", "x-ui-source": "git_repos" } as FieldSchema,
      ],
      ["prompt", { type: "string", title: "Запрос" }],
    ]);
    const tRevA = makeTask("rev-a", "Ревью A", [
      ["ai_model", { type: "string", title: "Модель ИИ", "x-ui-source": "ai_models" } as FieldSchema],
    ]);
    const tRevB = makeTask("rev-b", "Ревью B");
    const tasks: Tasks = new Map([
      [tAdr.uid, tAdr],
      [tRevA.uid, tRevA],
      [tRevB.uid, tRevB],
    ]);
    const s1 = taskStep("adr", { stepId: "step-1" });
    const s2a = taskStep("rev-a", { params: { ai_model: "account:codex-pilot:gpt-5.4" } });
    // Проверка обратной совместимости с legacy ext.aiModel
    const s2b = taskStep("rev-b", { aiModel: "account:claude-pro:claude-opus-4-6" });
    const s3 = taskStep("adr", { resumeFromStep: "step-1" });
    const s4 = taskStep("adr", { returnToStep: "step-1" });
    const steps: RuleStep[] = [s1, asRuleStep(newParallel([s2a, s2b])), s3, s4];
    const content: RuleContent = {
      ...emptyRule("work", "ADR"),
      steps,
    };
    const words = {
      units: new Map(),
      step: () => "",
      actionHead: () => "",
      suits: () => false,
    } as unknown as RuleWords;

    const html = renderWithProviders(
      <FlowList
        selfId={null}
        content={content}
        words={words}
        checks={[]}
        example={(s) => s}
        tasks={tasks}
        steps={steps}
        aiAccounts={accounts}
        onChange={() => undefined}
      />,
    );

    expect(html).toContain("Параллельно");
    expect(html).toContain("2 ветки");
    expect(html).toContain("Выполняются параллельно");
    expect(html).toContain(">2.1<");
    expect(html).toContain(">2.2<");
    expect(html).toContain("codex-pilot · gpt-5.4");
    expect(html).toContain("claude-pro · claude-opus-4-6");

    // Обе группы («Продолжить сессию» и «Вернуться к шагу») есть в селекторе шагов; у шага 3 выбран r:step-1, у шага 4 — g:step-1
    expect(html).toContain('<optgroup label="Продолжить сессию">');
    expect(html).toContain('<optgroup label="Вернуться к шагу">');
    expect(html).toContain('<option value="r:step-1" selected="">↩ Продолжить: 1. Написание ADR</option>');
    expect(html).toContain('<option value="g:step-1" selected="">⤴ Вернуться к: 1. Написание ADR</option>');
    // Дублирующий бейдж agt-step-badge-resume удалён
    expect(html).not.toContain("agt-step-badge-resume");

    // Внутри parallel-блока опции c:parallel и c:loop недоступны, и параллельные соседи 2.1/2.2 не предлагаются в resume
    const parGroupStart = html.indexOf('aria-label="Выполняются параллельно"');
    const parGroupSlice = html.slice(parGroupStart, html.indexOf(">3<"));
    expect(parGroupSlice).not.toContain('value="c:parallel"');
    expect(parGroupSlice).not.toContain('value="c:loop"');
    expect(parGroupSlice).not.toContain("↩ Продолжить: 2.1. Ревью A");
    expect(parGroupSlice).not.toContain("↩ Продолжить: 2.2. Ревью B");
    // А шаг 1 (до parallel) доступен для продолжения
    expect(parGroupSlice).toContain('value="r:step-1"');
  });

  test("ruleScheme и Scheme помечают шаг продолжения как «Продолжить» и связывают его с целевым шагом для стрелки", () => {
    const s1 = { control: "runWork", kind: "adr", stepId: "adr-write" } as unknown as RuleStep;
    const s2 = asRuleStep(
      newParallel([
        {
          control: "runWork",
          kind: "rev",
          params: { ai_model: "account:codex-pilot:gpt-5.4" },
        } as unknown as RuleRunWork,
      ]),
    );
    const s3 = {
      control: "runWork",
      kind: "adr",
      stepId: "adr-triage",
      resumeFromStep: "adr-write",
    } as unknown as RuleStep;

    const content: RuleContent = {
      ...emptyRule("work", "Добавить фичу"),
      steps: [s1, s2, s3],
    };
    const words = {
      units: new Map(),
      step: (st: RuleStep) => {
        if ("control" in st && st.control === "runWork") {
          return st.kind === "adr" ? "Написание ADR" : "Ревью ADR";
        }
        return "Параллельно";
      },
      actionHead: () => "",
      suits: () => false,
      isBroken: () => false,
      branchName: (_s: RuleStep, k: string) => k,
      hasRule: () => false,
    } as unknown as RuleWords;

    const tFn = ((id: string, values?: Record<string, string | number>) => {
      let msg = MESSAGES[id] ?? id;
      if (values) {
        for (const [k, v] of Object.entries(values)) {
          msg = msg.replaceAll(`{${k}}`, String(v));
        }
      }
      return msg;
    }) as unknown as Parameters<typeof ruleScheme>[1]["t"];

    const items = ruleScheme(content, { t: tFn, words, time: () => "" });
    const html = renderWithProviders(<Scheme items={items} />);

    expect(html).toContain('class="rch-sch-wrap has-resume"');
    expect(html).toContain('data-resume-links="1"');
    expect(html).toContain('data-scheme-step-id="adr-write"');
    expect(html).toContain('data-scheme-resume-to="adr-write"');
    expect(html).toContain("Продолжить");
    expect(html).toContain("1. Написание ADR");
    expect(html).toContain("rch-node resume");
  });

  test("ruleScheme и Scheme помечают returnToStep как «Вернуться к шагу» (linkKind: return) и рисуют сплошную стрелку .rch-resume-path.solid, а resumeFromStep — пунктирную", () => {
    const s1 = { control: "runWork", kind: "bug", stepId: "bug-work" } as unknown as RuleStep;
    const s2 = {
      control: "runWork",
      kind: "bug",
      stepId: "bug-resume",
      resumeFromStep: "bug-work",
    } as unknown as RuleStep;
    const s3 = {
      control: "runWork",
      kind: "bug",
      stepId: "bug-return",
      returnToStep: "bug-work",
    } as unknown as RuleStep;

    const content: RuleContent = {
      ...emptyRule("work", "Исправить баг"),
      steps: [s1, s2, s3],
    };
    const words = {
      units: new Map(),
      step: () => "Диагностика и фикс бага",
      unit: () => "Диагностика и фикс бага",
      gone: () => false,
      actionHead: () => "",
      suits: () => false,
      isBroken: () => false,
      branchName: (_s: RuleStep, k: string) => k,
      hasRule: () => false,
    } as unknown as RuleWords;

    const tFn = ((id: string, values?: Record<string, string | number>) => {
      let msg = MESSAGES[id] ?? id;
      if (values) {
        for (const [k, v] of Object.entries(values)) {
          msg = msg.replaceAll(`{${k}}`, String(v));
        }
      }
      return msg;
    }) as unknown as Parameters<typeof ruleScheme>[1]["t"];

    const items = ruleScheme(content, { t: tFn, words, time: () => "" });
    const resumeItem = items[2];
    const returnItem = items[3];
    expect(resumeItem && "linkKind" in resumeItem ? resumeItem.linkKind : undefined).toBe("resume");
    expect(returnItem && "linkKind" in returnItem ? returnItem.linkKind : undefined).toBe("return");
    expect(returnItem && "text" in returnItem ? returnItem.text : undefined).toBe("Вернуться к шагу");
    expect(returnItem && "look" in returnItem ? returnItem.look : undefined).toBe("return");

    const html = renderWithProviders(<Scheme items={items} />);
    expect(html).toContain('data-resume-links="2"');
    expect(html).toContain('data-scheme-link-kind="resume"');
    expect(html).toContain('data-scheme-link-kind="return"');
    expect(html).toContain("Вернуться к шагу");
    expect(html).toContain("rch-node resume");
    expect(html).toContain("rch-node return");

    const svgHtml = renderWithProviders(
      <ResumeArrowsOverlay
        width={400}
        height={300}
        markerId="m1"
        arrows={[
          { id: "a1", d: "M 100 100 L 20 100 L 20 20 L 100 20", title: "Продолжить", kind: "resume" },
          { id: "a2", d: "M 100 200 L 10 200 L 10 20 L 100 20", title: "Вернуться", kind: "return" },
        ]}
      />,
    );
    expect(svgHtml).toContain('class="rch-resume-path"');
    expect(svgHtml).toContain('class="rch-resume-path solid"');
    expect(svgHtml).toContain('marker-end="url(#m1)"');
    expect(svgHtml).toContain('marker-end="url(#m1-return)"');
  });

  test("В режиме «Схема» узлы заданий отображают название задания без префикса «Задание»", () => {
    const content = {
      start: "work",
      triggers: [],
      conditions: [],
      steps: [
        { control: "runWork", kind: "job-step-ai-bug-diagnose", stepId: "bug-work" },
        { control: "runWork", kind: "job-step-ai-bug-diagnose", stepId: "bug-retry", resumeFromStep: "bug-work" },
      ],
    } as unknown as RuleContent;

    const words = {
      step: (s: RuleStep) => ("control" in s && s.control === "runWork" ? "Задание «Диагностика и фикс бага»" : ""),
      unit: (uid: string) => (uid === "job-step-ai-bug-diagnose" ? "Диагностика и фикс бага" : uid),
      gone: () => false,
      target: () => "",
      checkKinds: () => [],
      isBroken: () => false,
      branchName: (_s: RuleStep, k: string) => k,
      hasRule: () => false,
    } as unknown as RuleWords;

    const tFn = ((id: string) => MESSAGES[id] ?? id) as unknown as Parameters<typeof ruleScheme>[1]["t"];
    const items = ruleScheme(content, { t: tFn, words, time: () => "" });
    const html = renderWithProviders(<Scheme items={items} />);

    expect(html).toContain("Диагностика и фикс бага");
    expect(html).toContain("1. Диагностика и фикс бага");
    expect(html).not.toContain("Задание «");
  });

  test("hasAiModelInParams распознаёт x-ui-source: ai_models / ai_model, а OWN исключает дублирующую секцию aiModels", () => {
    expect(OWN).toContain("aiModels");
    expect(hasAiModelInParams(undefined)).toBe(false);
    expect(hasAiModelInParams(null)).toBe(false);
    expect(hasAiModelInParams({})).toBe(false);
    expect(
      hasAiModelInParams({
        type: "object",
        properties: {
          prompt: { type: "string" },
          git_repo: { type: "string", "x-ui-source": "git_repos" },
        },
      }),
    ).toBe(false);
    expect(
      hasAiModelInParams({
        type: "object",
        properties: {
          model: { type: "string", "x-ui-source": "ai_models" },
        },
      }),
    ).toBe(true);
    expect(
      hasAiModelInParams({
        type: "object",
        properties: {
          ai_model: { type: "string" },
        },
      }),
    ).toBe(true);
    expect(
      hasAiModelInParams({
        type: "object",
        properties: {
          ai_models: { type: "array", items: { type: "string" } },
        },
      }),
    ).toBe(true);
  });

  test("defaultTaskParamsSchema содержит только параметр «Модель ИИ» (ai_model) без timeout_sec", () => {
    const tFn = ((id: string) => MESSAGES[id] ?? id) as unknown as Parameters<typeof defaultTaskParamsSchema>[0];
    const schema = defaultTaskParamsSchema(tFn);
    expect(Object.keys(schema.properties)).toEqual(["ai_model"]);
    expect(schema.properties).not.toHaveProperty("timeout_sec");
    expect(schema.properties.ai_model).toEqual({
      type: "string",
      title: "Модель ИИ",
      "x-ui-source": "ai_models",
    });
    expect(hasAiModelInParams(schema)).toBe(true);

    const html = renderWithProviders(
      <LaunchEditor value={schema} empty="Пусто" hint="Подсказка" onChange={() => undefined} />,
    );
    expect(html).toContain('data-code="ai_model"');
    expect(html).not.toContain('data-code="timeout_sec"');
    expect(html).toContain('<option value="ai_model" selected="">Модель ИИ</option>');
  });

  test("таймаут stagnation задаётся инлайново на ветвлении «Нет прогресса [N] мин», а не в CallFields", () => {
    const taskWithDefault: Task = {
      ...makeTask("diag", "Диагностика и фикс бага", [["prompt", { type: "string", title: "Запрос" }]]),
      outcomes: ["ok", "rejected", "stagnation", "failed"],
      timeoutSec: 1800,
    };

    // 1. CallFields больше никогда не рисует поле таймаута в параметрах (даже при наличии ветки stagnation)
    const htmlParams = renderWithProviders(
      <CallFields
        step={taskStep("diag", { timeoutSec: 1800, on: { stagnation: [] } })}
        task={taskWithDefault}
        defaultOpen
        onChange={() => undefined}
      />,
    );
    expect(htmlParams).toContain("Параметры (1)");
    expect(htmlParams).not.toContain("Нет прогресса через");
    expect(htmlParams).not.toContain("Ждать не дольше");

    // 2. В FlowList при настроенной ветке stagnation на бейдже ветвления появляется инлайновое поле «[30] мин»
    const tasksMap = new Map<string, Task>([["diag", taskWithDefault]]);
    const words = {
      units: new Map(),
      step: () => "",
      actionHead: () => "",
      suits: () => false,
    } as unknown as RuleWords;
    const stepsWithStag: RuleStep[] = [taskStep("diag", { timeoutSec: 1800, on: { stagnation: [] } })];
    const htmlBranch = renderWithProviders(
      <FlowList
        selfId={null}
        content={{ ...emptyRule("work", "Bug"), steps: stepsWithStag }}
        words={words}
        checks={[]}
        example={(x) => x}
        steps={stepsWithStag}
        tasks={tasksMap}
        aiAccounts={[]}
        onChange={() => undefined}
      />,
    );
    expect(htmlBranch).toContain('aria-label="Нет прогресса через"');
    expect(htmlBranch).toContain('value="30"');
    expect(htmlBranch).toContain('placeholder="30"');
    expect(htmlBranch).toContain(" мин</span>");

    // 3. Без настроенного переопределения, но с заданием без дефолта — плейсхолдер «∞»
    const tasksNoDefault = new Map<string, Task>([["diag", { ...taskWithDefault, timeoutSec: null }]]);
    const stepsInf: RuleStep[] = [taskStep("diag", { on: { stagnation: [] } })];
    const htmlInf = renderWithProviders(
      <FlowList
        selfId={null}
        content={{ ...emptyRule("work", "Bug"), steps: stepsInf }}
        words={words}
        checks={[]}
        example={(x) => x}
        steps={stepsInf}
        tasks={tasksNoDefault}
        aiAccounts={[]}
        onChange={() => undefined}
      />,
    );
    expect(htmlInf).toContain('aria-label="Нет прогресса через"');
    expect(htmlInf).toContain('placeholder="∞"');

    // 4. Удаление ветки stagnation очищает step.timeoutSec, а удаление другой ветки его сохраняет
    const stepWithBoth = taskStep("diag", {
      timeoutSec: 1800,
      on: { stagnation: [], rejected: [{ control: "break" }] },
    });
    const afterDropRejected = withOutcome(stepWithBoth, "rejected", undefined);
    expect(afterDropRejected.timeoutSec).toBe(1800);
    expect(afterDropRejected.on).toEqual({ stagnation: [] });

    const afterDropStagnation = withOutcome(stepWithBoth, "stagnation", undefined);
    expect(afterDropStagnation.timeoutSec).toBeUndefined();
    expect(afterDropStagnation.on).toEqual({ rejected: [{ control: "break" }] });

    // 6. changeTask очищает timeoutSec, если у нового задания нет исхода stagnation
    const switched = changeTask(stepWithBoth, taskStep("other"), ["ok", "failed"]);
    expect(switched.step.timeoutSec).toBeUndefined();
  });

  test("тип «Промпт и навыки» без кнопки «Выбрать файлы…» и с увеличенным окном промпта", () => {
    const html = renderWithProviders(
      <LaunchEditor
        value={{
          type: "object",
          properties: {
            prompt: {
              type: "array",
              items: { type: "string" },
              title: "Промпт и правила",
              "x-ui-files": true,
              default: ["skill://adr-format.mdc", "Напиши ADR"],
            },
          },
        }}
        empty="Пусто"
        hint="Подсказка"
        onChange={() => undefined}
      />,
    );
    expect(html).toContain('<option value="files" selected="">Промпт и навыки</option>');
    expect(html).not.toContain("файлы и строки");
    expect(html).not.toContain("Выбрать файлы");
    expect(html).not.toContain('type="file"');
    expect(html).toContain("sf-multi");
    expect(html).toContain('class="chk"');
    expect(html).toContain('type="checkbox" checked=""');
    expect(html).toContain("adr-format.mdc");
    expect(html).toContain("agt-prompt-textarea");
    expect(html).toContain('rows="8"');
  });

  test("changeTask при переключении с returnToStep очищает maxReturns/onMaxReturns и учитывает потерянные шаги в lost", () => {
    const nestedA = taskStep("esc-a");
    const nestedB = taskStep("esc-b");
    const returnStep = taskStep("bug", {
      stepId: "step-ret",
      returnToStep: "step-1",
      maxReturns: 4,
      onMaxReturns: [nestedA, nestedB],
    });

    expect(worksUnder(returnStep)).toBe(2);

    const root: RuleStep[] = [taskStep("bug", { stepId: "step-1" }), returnStep];
    const index = collectRunWorkIndex(root, (s) => s.kind, branchLetter);
    expect(index.map((x) => `${x.num}:${x.targetStep.kind}`)).toEqual(["1:bug", "2:bug", "2п.1:esc-a", "2п.2:esc-b"]);
    expect(priorStepsAt(root, index, "2п.", 1, branchLetter).map((x) => x.num)).toEqual(["1", "2", "2п.1"]);

    // Переключение на обычное задание сбрасывает maxReturns и onMaxReturns и считает 2 потерянных шага
    const toRegular = changeTask(returnStep, taskStep("other"), ["ok", "failed"]);
    expect(toRegular.lost).toBe(2);
    expect(asExtendedRunWork(toRegular.step)).toEqual({
      control: "runWork",
      kind: "other",
      stepId: "step-ret",
    });

    // Переключение на resumeFromStep также сбрасывает maxReturns и onMaxReturns и считает lost
    const toResume = changeTask(returnStep, taskStep("bug", { resumeFromStep: "step-1" }), ["ok", "failed"]);
    expect(toResume.lost).toBe(2);
    expect(asExtendedRunWork(toResume.step)).toEqual({
      control: "runWork",
      kind: "bug",
      stepId: "step-ret",
      resumeFromStep: "step-1",
    });
  });

  test("FlowList рендерит ветку «Если больше [3] возвратов» только у шага returnToStep (и не у resumeFromStep)", () => {
    const tBug = makeTask("bug", "Диагностика и фикс бага");
    const tEsc = makeTask("esc", "Эскалация владельцу");
    const tasks: Tasks = new Map([
      [tBug.uid, tBug],
      [tEsc.uid, tEsc],
    ]);
    const s1 = taskStep("bug", { stepId: "bug-work" });
    const sResume = taskStep("bug", { resumeFromStep: "bug-work" });
    const sReturn = taskStep("bug", { returnToStep: "bug-work" });
    const steps: RuleStep[] = [s1, sResume, sReturn];
    const content: RuleContent = { ...emptyRule("work", "Исправить баг"), steps };
    const words = {
      units: new Map(),
      step: () => "",
      actionHead: () => "",
      suits: () => false,
    } as unknown as RuleWords;

    const html = renderWithProviders(
      <FlowList
        selfId={null}
        content={content}
        words={words}
        checks={[]}
        example={(s) => s}
        tasks={tasks}
        steps={steps}
        aiAccounts={accounts}
        onChange={() => undefined}
      />,
    );

    // У шага 2 (resumeFromStep) ветки возвратов нет; у шага 3 (returnToStep) — ровно одна ветка
    const row2 = html.indexOf('aria-label="Пункт 2"');
    const row3 = html.indexOf('aria-label="Пункт 3"');
    expect(row2).toBeGreaterThan(-1);
    expect(row3).toBeGreaterThan(row2);
    const resumeSlice = html.slice(row2, row3);
    const returnSlice = html.slice(row3);

    expect(resumeSlice).not.toContain("agt-return-limit-badge");
    expect(resumeSlice).not.toContain("Если больше");

    expect(returnSlice).toContain("agt-return-limit-badge");
    expect(returnSlice).toContain("Если больше");
    expect(returnSlice).toContain("возвратов");
    expect(returnSlice).toContain('type="number"');
    expect(returnSlice).toContain('aria-label="Число возвратов"');
    expect(returnSlice).toContain('value="3"');
    expect(returnSlice).toContain("Закончить сценарий со сбоем");
    expect(returnSlice).toContain('aria-label="Пункт 3: больше 3 возвратов"');
  });

  test("ruleScheme добавляет узлу returnToStep ветку «Больше N возвратов» (по умолчанию сбой, с onMaxReturns — вложенные шаги)", () => {
    const s1 = { control: "runWork", kind: "bug", stepId: "bug-work" } as unknown as RuleStep;
    const sReturnDefault = {
      control: "runWork",
      kind: "bug",
      stepId: "bug-return-1",
      returnToStep: "bug-work",
    } as unknown as RuleStep;
    const sReturnBranch = {
      control: "runWork",
      kind: "bug",
      stepId: "bug-return-2",
      returnToStep: "bug-work",
      maxReturns: 5,
      onMaxReturns: [{ control: "runWork", kind: "esc" }],
    } as unknown as RuleStep;

    const content: RuleContent = {
      ...emptyRule("work", "Исправить баг"),
      steps: [s1, sReturnDefault, sReturnBranch],
    };
    const words = {
      units: new Map(),
      step: (st: RuleStep) =>
        "control" in st && st.control === "runWork" && st.kind === "esc" ? "Эскалация" : "Фикс бага",
      unit: (uid: string) => (uid === "esc" ? "Эскалация" : "Фикс бага"),
      gone: () => false,
      actionHead: () => "",
      suits: () => false,
      isBroken: () => false,
      branchName: (_s: RuleStep, k: string) => k,
      hasRule: () => false,
    } as unknown as RuleWords;

    const tFn = ((id: string, values?: Record<string, string | number>) => {
      let msg = MESSAGES[id] ?? id;
      if (values) {
        for (const [k, v] of Object.entries(values)) {
          msg = msg.replaceAll(`{${k}}`, String(v));
        }
      }
      return msg;
    }) as unknown as Parameters<typeof ruleScheme>[1]["t"];

    const items = ruleScheme(content, { t: tFn, words, time: () => "" });
    const defaultNode = items[2];
    const branchNode = items[3];

    expect(defaultNode && "linkKind" in defaultNode ? defaultNode.linkKind : undefined).toBe("return");
    expect(defaultNode && "exits" in defaultNode ? defaultNode.exits : undefined).toEqual([
      {
        label: "Больше 3 возвратов",
        text: "Закончить сценарий со сбоем",
        row: undefined,
      },
    ]);

    expect(branchNode && "linkKind" in branchNode ? branchNode.linkKind : undefined).toBe("return");
    const branchExits = branchNode && "exits" in branchNode ? branchNode.exits : undefined;
    expect(branchExits).toHaveLength(1);
    expect(branchExits?.[0]?.label).toBe("Больше 5 возвратов");
    expect(branchExits?.[0]?.list).toHaveLength(1);
    const nested = branchExits?.[0]?.list?.[0];
    expect(nested && "text" in nested ? nested.text : undefined).toBe("Эскалация");
    expect(nested && "num" in nested ? nested.num : undefined).toBe("3п.1");

    const html = renderWithProviders(<Scheme items={items} />);
    expect(html).toContain('data-resume-links="2"');
    expect(html).toContain("Больше 3 возвратов");
    expect(html).toContain("Закончить сценарий со сбоем");
    expect(html).toContain("Больше 5 возвратов");
    expect(html).toContain("Эскалация");
  });

  test("control: return (g:__start__ и возврат к loop / runWork): чистый шаг, материализация stepId на loop и обход onMaxReturns", () => {
    const startStep = makePureReturnStep(RETURN_START_TARGET);
    expect(startStep).toEqual({
      control: "return",
      targetStep: "start",
      maxReturns: 3,
    });
    expect(isReturnStep(startStep)).toBe(true);
    expect(asReturnStep(startStep)?.targetStep).toBe("start");
    expect(optionId(startStep)).toBe(RETURN_START_OPTION_ID);
    expect(optionId(startStep)).toBe("g:__start__");
    expect(optionId(makePureReturnStep("loop-1"))).toBe("g:loop-1");
    expect(canRepeat(startStep, 0, 2)).toBe(false);

    // При смене цели с существующего ReturnStep сохраняются maxReturns и onMaxReturns
    const escTask = taskStep("esc");
    const retWithBranch = asRuleStep({
      control: "return",
      targetStep: "loop-1",
      maxReturns: 5,
      onMaxReturns: [escTask, { control: "break" }],
    });
    expect(branchesOf(retWithBranch)).toEqual([["onMaxReturns", [escTask, { control: "break" }]]]);
    expect(allSteps([retWithBranch])).toEqual([retWithBranch, escTask, { control: "break" }]);
    expect(worksUnder(retWithBranch)).toBe(1);
    expect(worksIn([retWithBranch])).toBe(1);
    expect(withoutRounds(retWithBranch)).toEqual({
      control: "return",
      targetStep: "loop-1",
      maxReturns: 5,
      onMaxReturns: [escTask],
    });
    expect(makePureReturnStep(RETURN_START_TARGET, retWithBranch)).toEqual({
      control: "return",
      targetStep: "start",
      maxReturns: 5,
      onMaxReturns: [escTask, { control: "break" }],
    });

    // Внутри loop.onExhausted доступны «В начало сценария», сам цикл (1. Повторять до 3 раундов) и 1.1 / 1.2
    const s11 = taskStep("judge");
    const s12 = taskStep("fix");
    const ex1 = taskStep("diag");
    const loopStep: RuleStep = {
      control: "loop",
      maxRounds: 3,
      steps: [s11, s12],
      onExhausted: [ex1],
    };
    const root: RuleStep[] = [loopStep];
    const names: Record<string, string> = {
      judge: "Суд и мутационный gate",
      fix: "Доработка",
      diag: "Диагностика",
    };
    const returnIdx = collectReturnTargets(
      root,
      (s) => names[s.kind] ?? s.kind,
      (lp) => `Повторять до ${lp.maxRounds} раундов`,
      branchLetter,
    );

    // На самом первом корневом шаге (prefix "", index 0) возврат не предлагается
    expect(priorReturnTargetsAt(root, returnIdx, "", 0, branchLetter, "В начало сценария")).toEqual([]);

    // Внутри loop.onExhausted (1к.2 — вставка после ex1) видны start, сам loop и 1.1, 1.2, 1к.1
    const targetsInEx = priorReturnTargetsAt(root, returnIdx, "1к.", 1, branchLetter, "В начало сценария");
    expect(targetsInEx.map((x) => `${x.targetStep}:${x.label}`)).toEqual([
      "start:В начало сценария",
      "loop-1:1. Повторять до 3 раундов",
      "step-1-1:1.1. Суд и мутационный gate",
      "step-1-2:1.2. Доработка",
      "step-1-1-2:1к.1. Диагностика",
    ]);

    // appendPureReturnStep с целью loop-1 атомарно материализует stepId: "loop-1" на самом цикле
    const loopTarget = targetsInEx[1];
    if (!loopTarget) throw new Error("expected loop target");
    const appendedLoopRet = appendPureReturnStep(root, "1к.", loopTarget, branchLetter);
    expect(appendedLoopRet.added).toEqual({
      control: "return",
      targetStep: "loop-1",
      maxReturns: 3,
    });
    const updatedLoop = appendedLoopRet.steps[0];
    expect(updatedLoop && isLoop(updatedLoop)).toBe(true);
    if (updatedLoop && isLoop(updatedLoop)) {
      expect((updatedLoop as ExtendedLoop).stepId).toBe("loop-1");
      expect(updatedLoop.onExhausted).toHaveLength(2);
      expect(updatedLoop.onExhausted?.[1]).toEqual({
        control: "return",
        targetStep: "loop-1",
        maxReturns: 3,
      });
    }

    // replaceStepWithPureReturn с целью start (g:__start__) заменяет шаг и не трогает stepId цикла
    const startTarget = targetsInEx[0];
    if (!startTarget) throw new Error("expected start target");
    const replacedWithStart = replaceStepWithPureReturn(root, ex1, startTarget);
    const loopAfterStart = replacedWithStart[0];
    if (loopAfterStart && isLoop(loopAfterStart)) {
      expect(asExtendedLoop(loopAfterStart).stepId).toBeUndefined();
      expect(loopAfterStart.onExhausted).toEqual([
        {
          control: "return",
          targetStep: "start",
          maxReturns: 3,
        },
      ]);
    }
  });

  test("FlowList внутри loop.onExhausted предлагает «⤴ В начало сценария», сам цикл и 1.1/1.2; ReturnStep рисует инлайновый maxReturns + onMaxReturns без CallFields", () => {
    const tJudge = makeTask("judge", "Суд и мутационный gate", [["prompt", { type: "string", title: "Запрос" }]]);
    const tFix = makeTask("fix", "Доработка по замечаниям", [["prompt", { type: "string", title: "Запрос" }]]);
    const tEsc = makeTask("esc", "Эскалация владельцу");
    const tasks: Tasks = new Map([
      [tJudge.uid, tJudge],
      [tFix.uid, tFix],
      [tEsc.uid, tEsc],
    ]);

    const retStart = asRuleStep({
      control: "return",
      targetStep: "start",
      maxReturns: 4,
      onMaxReturns: [taskStep("esc")],
    });
    const loopStep: RuleStep = {
      control: "loop",
      maxRounds: 3,
      steps: [taskStep("judge"), taskStep("fix")],
      onExhausted: [retStart],
    };
    const steps: RuleStep[] = [loopStep];
    const content: RuleContent = { ...emptyRule("work", "ADR"), steps };
    const words = {
      units: new Map(),
      step: () => "",
      actionHead: () => "",
      suits: () => false,
    } as unknown as RuleWords;

    const html = renderWithProviders(
      <FlowList
        selfId={null}
        content={content}
        words={words}
        checks={[]}
        example={(s) => s}
        tasks={tasks}
        steps={steps}
        aiAccounts={accounts}
        onChange={() => undefined}
      />,
    );

    const retRowIdx = html.indexOf('aria-label="Пункт 1к.1"');
    expect(retRowIdx).toBeGreaterThan(-1);
    const retSlice = html.slice(retRowIdx);

    // В группе «Вернуться к шагу» первым идёт «⤴ В начало сценария» (g:__start__), затем цикл и 1.1 / 1.2
    const optGroupIdx = retSlice.indexOf('<optgroup label="Вернуться к шагу">');
    expect(optGroupIdx).toBeGreaterThan(-1);
    const optGroupSlice = retSlice.slice(optGroupIdx, retSlice.indexOf("</optgroup>", optGroupIdx));
    expect(optGroupSlice).toContain('<option value="g:__start__" selected="">⤴ В начало сценария</option>');
    expect(optGroupSlice).toContain("⤴ Вернуться к: 1. Повторять до 3 раундов");
    expect(optGroupSlice).toContain("⤴ Вернуться к: 1.1. Суд и мутационный gate");
    expect(optGroupSlice).toContain("⤴ Вернуться к: 1.2. Доработка по замечаниям");
    // «В начало сценария» стоит строго первым внутри optgroup
    expect(optGroupSlice.indexOf('value="g:__start__"')).toBeLessThan(
      optGroupSlice.indexOf("1. Повторять до 3 раундов"),
    );

    // На самом шаге ReturnStep (до вложенного 1к.1п.1) НЕТ CallFields («Параметры») и кнопки «Открыть задание»
    const nestedTaskIdx = retSlice.indexOf('aria-label="Пункт 1к.1п.1"');
    expect(nestedTaskIdx).toBeGreaterThan(-1);
    const retOwnSlice = retSlice.slice(0, nestedTaskIdx);
    expect(retOwnSlice).not.toContain("Параметры");
    expect(retOwnSlice).not.toContain("Открыть задание");

    // Есть инлайновый ввод maxReturns и ветка onMaxReturns («Если больше [4] возвратов»)
    expect(retOwnSlice).toContain("agt-return-limit-badge");
    expect(retOwnSlice).toContain("Если больше");
    expect(retOwnSlice).toContain("возвратов");
    expect(retOwnSlice).toContain('aria-label="Число возвратов"');
    expect(retOwnSlice).toContain('value="4"');
    expect(retOwnSlice).toContain('aria-label="Пункт 1к.1: больше 4 возвратов"');
  });

  test("ruleScheme, Scheme и measureResumeArrows рисуют сплошную стрелку .rch-resume-path.solid от control: return (targetStep: start и loop-1) к первому шагу и рамке цикла", () => {
    const loopStep = asRuleStep({
      control: "loop",
      stepId: "loop-1",
      maxRounds: 3,
      steps: [taskStep("judge", { stepId: "step-judge" }), taskStep("fix", { stepId: "step-fix" })],
      onExhausted: [
        asRuleStep({
          control: "return",
          targetStep: "start",
          maxReturns: 3,
        }),
        asRuleStep({
          control: "return",
          targetStep: "loop-1",
          maxReturns: 2,
          onMaxReturns: [{ control: "runWork", kind: "esc" }],
        }),
      ],
    });

    const content: RuleContent = {
      ...emptyRule("work", "Сценарий с возвратом"),
      steps: [loopStep],
    };
    const words = {
      units: new Map(),
      step: (st: RuleStep) => {
        if (isLoop(st)) return `Повторять до ${st.maxRounds} раундов`;
        if ("control" in st && st.control === "runWork") {
          if (st.kind === "judge") return "Суд";
          if (st.kind === "fix") return "Доработка";
          return "Эскалация";
        }
        return "";
      },
      unit: (uid: string) => (uid === "judge" ? "Суд" : uid === "fix" ? "Доработка" : "Эскалация"),
      gone: () => false,
      actionHead: () => "",
      suits: () => false,
      isBroken: () => false,
      branchName: (_s: RuleStep, k: string) => (k === "onExhausted" ? "если раунды кончились" : k),
      hasRule: () => false,
    } as unknown as RuleWords;

    const tFn = ((id: string, values?: Record<string, string | number>) => {
      let msg = MESSAGES[id] ?? id;
      if (values) {
        for (const [k, v] of Object.entries(values)) {
          msg = msg.replaceAll(`{${k}}`, String(v));
        }
      }
      if (id === "agt.work.returnLoopLabel" && values?.["n"] !== undefined) {
        return `Повторять до ${values["n"]} раундов`;
      }
      return msg;
    }) as unknown as Parameters<typeof ruleScheme>[1]["t"];

    const items = ruleScheme(content, { t: tFn, words, time: () => "" });
    const loopBox = items[1];
    expect(loopBox && "stepId" in loopBox ? loopBox.stepId : undefined).toBe("loop-1");
    expect(loopBox && "extraTargetIds" in loopBox ? loopBox.extraTargetIds : undefined).toEqual(["start"]);

    const exhaustedList = loopBox && "head" in loopBox ? loopBox.foot?.[0]?.list : undefined;
    expect(exhaustedList).toHaveLength(2);
    const startRetNode = exhaustedList?.[0];
    const loopRetNode = exhaustedList?.[1];
    expect(startRetNode && "resumeTo" in startRetNode ? startRetNode.resumeTo : undefined).toBe("start");
    expect(startRetNode && "linkKind" in startRetNode ? startRetNode.linkKind : undefined).toBe("return");
    expect(startRetNode && "text" in startRetNode ? startRetNode.text : undefined).toBe("Вернуться к шагу");
    expect(startRetNode && "lines" in startRetNode ? startRetNode.lines : undefined).toEqual([
      { text: "В начало сценария" },
    ]);
    expect(startRetNode && "exits" in startRetNode ? startRetNode.exits : undefined).toEqual([
      { label: "Больше 3 возвратов", text: "Закончить сценарий со сбоем", row: undefined },
    ]);

    expect(loopRetNode && "resumeTo" in loopRetNode ? loopRetNode.resumeTo : undefined).toBe("loop-1");
    expect(loopRetNode && "linkKind" in loopRetNode ? loopRetNode.linkKind : undefined).toBe("return");
    expect(loopRetNode && "lines" in loopRetNode ? loopRetNode.lines : undefined).toEqual([
      { text: "1. Повторять до 3 раундов" },
    ]);
    expect(loopRetNode && "exits" in loopRetNode ? loopRetNode.exits?.[0]?.label : undefined).toBe(
      "Больше 2 возвратов",
    );

    const html = renderWithProviders(<Scheme items={items} />);
    expect(html).toContain('class="rch-sch-wrap has-resume"');
    expect(html).toContain('data-resume-links="2"');
    expect(html).toContain('data-scheme-step-id="loop-1"');
    expect(html).toContain('data-scheme-start="true"');
    expect(html).toContain('data-scheme-resume-to="start"');
    expect(html).toContain('data-scheme-resume-to="loop-1"');
    expect(html).toContain('data-scheme-link-kind="return"');
    expect(html).toContain("В начало сценария");
    expect(html).toContain("1. Повторять до 3 раундов");

    // Проверяем расчёт геометрии сплошной стрелки от control: return (targetStep: start) к первому шагу сценария
    const fakeEl = (top: number, left: number, width: number, height: number) =>
      ({
        getBoundingClientRect: () => ({
          top,
          left,
          right: left + width,
          bottom: top + height,
          width,
          height,
          x: left,
          y: top,
          toJSON: () => ({}),
        }),
      }) as unknown as HTMLElement;
    const origGcs = globalThis.getComputedStyle;
    globalThis.getComputedStyle = (() => ({ direction: "ltr" })) as unknown as typeof getComputedStyle;
    try {
      const wrapEl = fakeEl(0, 0, 500, 400);
      const firstStepEl = fakeEl(40, 80, 240, 36);
      const retStartEl = fakeEl(260, 120, 220, 36);
      const measured = measureResumeArrows(
        wrapEl,
        new Map([
          ["loop-1", firstStepEl],
          ["start", firstStepEl],
        ]),
        new Map([
          ["src-start", { el: retStartEl, to: "start", title: "Возвращает в начало сценария", kind: "return" }],
        ]),
      );
      expect(measured.arrows).toHaveLength(1);
      expect(measured.arrows[0]?.kind).toBe("return");
      const svgHtml = renderWithProviders(
        <ResumeArrowsOverlay
          width={measured.width}
          height={measured.height}
          arrows={measured.arrows}
          markerId="m-ret"
        />,
      );
      expect(svgHtml).toContain('class="rch-resume-path solid"');
      expect(svgHtml).toContain('marker-end="url(#m-ret-return)"');
      expect(svgHtml).toContain("Возвращает в начало сценария");
    } finally {
      globalThis.getComputedStyle = origGcs;
    }
  });

  test("валидация сценария (ruleProblem / itemProblems) принимает control: return без ошибок", () => {
    const tJudge = makeTask("judge", "Суд");
    const tEsc = makeTask("esc", "Эскалация");
    const tasks: Tasks = new Map([
      [tJudge.uid, tJudge],
      [tEsc.uid, tEsc],
    ]);
    const retStep = asRuleStep({
      control: "return",
      targetStep: "start",
      maxReturns: 3,
      onMaxReturns: [taskStep("esc")],
    });
    const content: RuleContent = {
      ...emptyRule("work", "Проверка return"),
      steps: [taskStep("judge", { stepId: "step-1" }), retStep],
    };
    const tFn = ((id: string) => MESSAGES[id] ?? id) as unknown as Tools["t"];
    const tools: Tools = {
      t: tFn,
      text: (v) => (typeof v === "string" ? v : (v?.text ?? "")),
      word: (k, fallback) => MESSAGES[k] ?? fallback,
      kinds: new Map(),
      reference: {
        ...reference,
        ruleStarts: ["work"],
        ruleTargets: { areas: [], fromEvent: false },
        ruleConditions: [],
        ruleActions: [],
        ruleChecks: [],
        ruleFeatures: [],
        templateVars: [],
      } as unknown as Reference,
      words: {
        units: new Map(),
        missing: new Set(),
        events: [],
        actions: [],
        gone: () => false,
        actionHead: () => "",
        event: () => "",
        eventKinds: () => [],
        actionKinds: () => [],
        conditionKinds: () => [],
        checkKinds: () => [],
        targetKind: () => undefined,
        area: () => "",
        noun: () => "device",
        fields: { problem: () => "" },
      } as unknown as RuleWords,
      roles: [],
      serverDomain: () => undefined,
      schedules: [],
      groups: [],
      rules: [],
      tasks,
      notifiers: { email: [], sms: [] },
    };

    expect(ruleProblem(content, null, tools)).toBe("");
    expect(itemProblems(content, null, tools).steps.get(retStep)).toBe("");
  });
});
