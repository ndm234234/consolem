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
import { ruleScheme } from "../scheme/fromRule";
import { Scheme } from "../scheme/Scheme";
import { FlowList } from "./FlowList";
import { LaunchEditor } from "./LaunchFields";
import { ParamFields } from "./ParamFields";
import { defaultTaskParamsSchema, hasAiModelInParams, OWN } from "./useWorkForm";
import {
  appendResumeStep,
  asExtendedRunWork,
  asRuleStep,
  canRepeat,
  changeTask,
  collectRunWorkIndex,
  isLoop,
  isParallel,
  makeResumeStep,
  newLoop,
  newParallel,
  NOT_CHOSEN,
  priorStepsAt,
  priorStepsFor,
  replaceStepWithResume,
  withoutRounds,
  worksIn,
  worksUnder,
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

  test("optionId возвращает r:<resumeFromStep> для шага продолжения и w:<kind> для обычного задания", () => {
    expect(optionId(taskStep("adr"))).toBe("w:adr");
    expect(optionId(taskStep("adr", { resumeFromStep: "step-1" }))).toBe("r:step-1");
    expect(optionId(taskStep("impl", { stepId: "code-implement", resumeFromStep: "code-implement" }))).toBe("w:impl");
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
    const steps: RuleStep[] = [s1, asRuleStep(newParallel([s2a, s2b])), s3];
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

    // Группа «Продолжить сессию» есть в селекторе шагов и у шага 3 выбран r:step-1
    expect(html).toContain('<optgroup label="Продолжить сессию">');
    expect(html).toContain('<option value="r:step-1" selected="">↩ Продолжить: 1. Написание ADR</option>');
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

  test("defaultTaskParamsSchema ставит параметр «Модель ИИ» (ai_model) первым перед timeout_sec", () => {
    const tFn = ((id: string) => MESSAGES[id] ?? id) as unknown as Parameters<typeof defaultTaskParamsSchema>[0];
    const schema = defaultTaskParamsSchema(tFn);
    expect(Object.keys(schema.properties)).toEqual(["ai_model", "timeout_sec"]);
    expect(schema.properties.ai_model).toEqual({
      type: "string",
      title: "Модель ИИ",
      "x-ui-source": "ai_models",
    });
    expect(hasAiModelInParams(schema)).toBe(true);

    const html = renderWithProviders(
      <LaunchEditor value={schema} empty="Пусто" hint="Подсказка" onChange={() => undefined} />,
    );
    const aiIdx = html.indexOf('data-code="ai_model"');
    const timeoutIdx = html.indexOf('data-code="timeout_sec"');
    expect(aiIdx).toBeGreaterThan(-1);
    expect(timeoutIdx).toBeGreaterThan(aiIdx);
    expect(html).toContain('<option value="ai_model" selected="">Модель ИИ</option>');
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
});
