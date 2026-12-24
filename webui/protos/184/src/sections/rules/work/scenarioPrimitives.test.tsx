import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { IntlProvider } from "react-intl";
import { describe, expect, test, vi } from "vitest";
import type { Reference, RuleContent, RuleRunWork, RuleStep } from "../../../core/api/gen/contract.schemas";
import agtRu from "../../../core/i18n/agt184.ru.json";
import { SystemPart } from "../../../core/kinds/SystemProvider";
import { buildSystem } from "../../../core/kinds/system";
import ru from "../../../../lang/ru.json";
import { buildAiModelOptions, formatAiModelLabel } from "../agt/api";
import type { AiAccount } from "../agt/types";
import { allSteps, branchesOf, emptyRule } from "../model";
import type { RuleWords } from "../words";
import { CallFields } from "./CallFields";
import { FlowList } from "./FlowList";
import {
  applyAiModelSelection,
  applyResumeSelection,
  asExtendedRunWork,
  asRuleStep,
  canRepeat,
  changeTask,
  collectRunWorkIndex,
  isLoop,
  isParallel,
  newLoop,
  newParallel,
  NOT_CHOSEN,
  priorStepsFor,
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

function makeTask(uid: string, name: string, required: string[] = []): Task {
  const fields: Task["fields"] = required.map((k) => [k, { type: "string", title: k }]);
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

describe("flow helpers for parallel, aiModel, resumeFromStep", () => {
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

  test("changeTask сохраняет stepId, aiModel, resumeFromStep и timeoutSec", () => {
    const prev = taskStep("a", {
      stepId: "step-1",
      aiModel: "account:codex-pilot:gpt-5.4",
      resumeFromStep: "step-0",
      timeoutSec: 120,
    });
    const res = changeTask(prev, taskStep("b"), ["ok", "failed"]);
    expect(asExtendedRunWork(res.step)).toMatchObject({
      control: "runWork",
      kind: "b",
      stepId: "step-1",
      aiModel: "account:codex-pilot:gpt-5.4",
      resumeFromStep: "step-0",
      timeoutSec: 120,
    });
  });

  test("priorStepsFor исключает параллельных соседей и включает все более ранние шаги", () => {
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
    const index = collectRunWorkIndex(
      steps,
      (s) => names[s.kind] ?? s.kind,
      (b) => LETTERS[b] ?? b,
    );

    expect(priorStepsFor(index, s1)).toEqual([]);
    expect(priorStepsFor(index, s2a).map((p) => p.label)).toEqual(["1. Написание ADR"]);
    // s2b идёт параллельно с s2a: может продолжать s1, но НЕ s2a
    expect(priorStepsFor(index, s2b).map((p) => p.label)).toEqual(["1. Написание ADR"]);
    // s3 идёт после parallel-барьера: видит s1, s2a и s2b
    expect(priorStepsFor(index, s3).map((p) => p.label)).toEqual(["1. Написание ADR", "2.1. Ревью A", "2.2. Ревью B"]);
  });

  test("applyResumeSelection атомарно материализует stepId на целевом шаге и снимает aiModel на текущем", () => {
    const s1 = taskStep("adr");
    const s2 = taskStep("fix", { aiModel: "account:codex-pilot:gpt-5.4" });
    const root: RuleStep[] = [s1, newLoop([s2])];
    const index = collectRunWorkIndex(
      root,
      (s) => (s.kind === "adr" ? "Написание ADR" : "Доработка"),
      (b) => LETTERS[b] ?? b,
    );
    const priors = priorStepsFor(index, s2);
    expect(priors).toHaveLength(1);
    expect(priors[0]?.stepId).toBe("step-1");
    expect(priors[0]?.hasStepId).toBe(false);

    const updated = applyResumeSelection(root, s2, "step-1", priors);
    const updatedS1 = asExtendedRunWork(updated[0] as RuleRunWork);
    const updatedLoop = updated[1];
    expect(updatedS1.stepId).toBe("step-1");
    expect(updatedLoop && isLoop(updatedLoop)).toBe(true);
    if (updatedLoop && isLoop(updatedLoop)) {
      const updatedS2 = asExtendedRunWork(updatedLoop.steps[0] as RuleRunWork);
      expect(updatedS2.resumeFromStep).toBe("step-1");
      expect(updatedS2.aiModel).toBeUndefined();
    }

    // Снятие resumeFromStep удаляет поле без затрагивания stepId на s1
    const index2 = collectRunWorkIndex(
      updated,
      (s) => s.kind,
      (b) => LETTERS[b] ?? b,
    );
    const loopStep = updated[1];
    if (loopStep && isLoop(loopStep)) {
      const curS2 = loopStep.steps[0] as RuleRunWork;
      const cleared = applyResumeSelection(updated, curS2, "", priorStepsFor(index2, curS2));
      expect(asExtendedRunWork(cleared[0] as RuleRunWork).stepId).toBe("step-1");
      const loopAfter = cleared[1];
      if (loopAfter && isLoop(loopAfter)) {
        expect(asExtendedRunWork(loopAfter.steps[0] as RuleRunWork).resumeFromStep).toBeUndefined();
      }
    }
  });

  test("applyAiModelSelection и buildAiModelOptions берут строго allowed_models включённых учёток", () => {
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
    const opts = buildAiModelOptions(accounts);
    expect(opts).toEqual([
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

    const withModel = applyAiModelSelection(taskStep("a"), "account:codex-pilot:gpt-5.4");
    expect(asExtendedRunWork(withModel).aiModel).toBe("account:codex-pilot:gpt-5.4");
    const cleared = applyAiModelSelection(withModel, "");
    expect(asExtendedRunWork(cleared).aiModel).toBeUndefined();
  });
});

describe("CallFields & FlowList rendering", () => {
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
    return renderToStaticMarkup(
      <QueryClientProvider client={qc}>
        <IntlProvider locale="ru" messages={MESSAGES}>
          <SystemPart system={system}>{node}</SystemPart>
        </IntlProvider>
      </QueryClientProvider>,
    );
  }

  test("CallFields рисует aiModel и resumeFromStep в сценарии, считает n/total и блокирует aiModel при resumeFromStep", () => {
    const tAdr = makeTask("adr", "Написание ADR");
    const s1 = taskStep("adr", { stepId: "step-1" });
    const s2 = taskStep("adr", { aiModel: "account:codex-pilot:gpt-5.4" });
    const priors = [{ stepId: "step-1", hasStepId: true, targetStep: s1, label: "1. Написание ADR", num: "1" }];

    const htmlModel = renderWithProviders(
      <CallFields
        step={s2}
        task={tAdr}
        priorSteps={priors}
        aiAccounts={accounts}
        defaultOpen
        onChange={() => undefined}
      />,
    );
    // Параметры: 1/3 (timeout + aiModel + resumeFromStep, настроена aiModel)
    expect(htmlModel).toContain("Параметры: 1/3");
    expect(htmlModel).toContain("Модель ИИ");
    expect(htmlModel).toContain("По настройке задания");
    expect(htmlModel).toContain("account:codex-pilot:gpt-5.4");
    expect(htmlModel).toContain("codex-pilot · gpt-5.4");
    expect(htmlModel).not.toContain("hidden-model");
    expect(htmlModel).toContain("Продолжить сессию шага");
    expect(htmlModel).toContain("Новая сессия");
    expect(htmlModel).toContain("1. Написание ADR");

    const s2Resumed = taskStep("adr", { resumeFromStep: "step-1" });
    const htmlResumed = renderWithProviders(
      <CallFields
        step={s2Resumed}
        task={tAdr}
        priorSteps={priors}
        aiAccounts={accounts}
        defaultOpen
        onChange={() => undefined}
      />,
    );
    expect(htmlResumed).toContain("Параметры: 1/3");
    expect(htmlResumed).toContain("Используется модель продолжаемого шага");
    expect(htmlResumed).toMatch(/aria-label="Модель ИИ"[^>]*disabled=""/);

    // В обычном правиле (alone) поля сценария не показываются
    const htmlAlone = renderWithProviders(
      <CallFields
        step={s2}
        task={tAdr}
        alone
        priorSteps={priors}
        aiAccounts={accounts}
        defaultOpen
        onChange={() => undefined}
      />,
    );
    expect(htmlAlone).not.toContain("Модель ИИ");
    expect(htmlAlone).not.toContain("Продолжить сессию шага");
  });

  test("FlowList рисует parallel-блок, вложенные ветки и компактные бейджи модели и продолжения шага", () => {
    const tAdr = makeTask("adr", "Написание ADR");
    const tRevA = makeTask("rev-a", "Ревью A");
    const tRevB = makeTask("rev-b", "Ревью B");
    const tasks: Tasks = new Map([
      [tAdr.uid, tAdr],
      [tRevA.uid, tRevA],
      [tRevB.uid, tRevB],
    ]);
    const s1 = taskStep("adr", { stepId: "step-1" });
    const s2a = taskStep("rev-a", { aiModel: "account:codex-pilot:gpt-5.4" });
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
    expect(html).toContain("↩ Продолжить: 1. Написание ADR");
    // В верхнем списке опция c:parallel доступна, а внутри вложенного parallel-блока — нет
    const topAddIdx = html.lastIndexOf("Добавить задание");
    expect(topAddIdx).toBeGreaterThan(-1);
    const parGroupStart = html.indexOf('aria-label="Выполняются параллельно"');
    const parGroupSlice = html.slice(parGroupStart, html.indexOf(">3<"));
    expect(parGroupSlice).not.toContain('value="c:parallel"');
    expect(parGroupSlice).not.toContain('value="c:loop"');
  });
});
