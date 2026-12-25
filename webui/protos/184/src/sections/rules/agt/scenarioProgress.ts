import type { Rule, Unit } from "../../../core/api/gen/contract.schemas";
import { isClosedWork } from "./format";
import type { AgtWork, AgtWorkStep, WorkState } from "./types";

export type StepDisplayState = WorkState | "planned" | "skipped";

export interface ScenarioStepSlot {
  key: string;
  index: number;
  name: string;
  state: StepDisplayState;
  isPlanned: boolean;
  runs: AgtWorkStep[];
}

export interface ScenarioProgress {
  scenarioName: string | null;
  slots: ScenarioStepSlot[];
  total: number;
  completed: number;
  currentIndex: number | null;
}

export interface ScenarioStepLabels {
  loop: (label: string, maxRounds: number) => string;
  parallel: (label: string) => string;
  generic: (n: number) => string;
}

interface StepTemplate {
  key: string;
  name: string;
  codes: Set<string>;
  multi: boolean;
}

type JsonObj = Record<string, unknown>;

function isObj(v: unknown): v is JsonObj {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function asStr(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

function asNum(v: unknown): number {
  return typeof v === "number" && Number.isFinite(v) ? v : 0;
}

function isDoneState(state: WorkState): boolean {
  return state === "done" || state === "closed" || state === "final";
}

function isFailedState(state: WorkState): boolean {
  return state === "rejected" || state === "cancelled";
}

function buildStepDefLookup(stepDefs: readonly Unit[]) {
  const byUid = new Map<string, { name: string; code: string }>();
  const byCode = new Map<string, { name: string; code: string }>();
  for (const u of stepDefs) {
    const code = asStr(u.properties["code"]);
    const info = { name: u.name || code || u.uid, code: code || u.uid };
    byUid.set(u.uid, info);
    if (code) byCode.set(code, info);
  }
  const resolveKind = (kind: string): { name: string; code: string } | null => {
    if (!kind) return null;
    const hit = byUid.get(kind) ?? byCode.get(kind);
    if (hit) return hit;
    return null;
  };
  return { resolveKind };
}

function collectNestedKinds(step: unknown, out: string[]): void {
  if (!isObj(step)) return;
  const kind = asStr(step["kind"]);
  if (kind) out.push(kind);
  for (const field of ["steps", "then", "else", "onExhausted"]) {
    const arr = step[field];
    if (Array.isArray(arr)) {
      for (const child of arr) collectNestedKinds(child, out);
    }
  }
  const onMap = step["on"];
  if (isObj(onMap)) {
    for (const branch of Object.values(onMap)) {
      if (Array.isArray(branch)) {
        for (const child of branch) collectNestedKinds(child, out);
      }
    }
  }
}

function summarizeKinds(
  kinds: readonly string[],
  resolveKind: (kind: string) => { name: string; code: string } | null,
  joiner: string,
): { names: string[]; label: string } {
  const counts = new Map<string, number>();
  const order: string[] = [];
  for (const k of kinds) {
    const resolved = resolveKind(k);
    if (!resolved) continue;
    const name = resolved.name;
    if (!counts.has(name)) order.push(name);
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  const parts = order.map((name) => {
    const count = counts.get(name) ?? 1;
    return count > 1 ? `${name} ×${count}` : name;
  });
  return { names: order, label: parts.join(joiner) };
}

function buildTemplates(rule: Rule, stepDefs: readonly Unit[], labels: ScenarioStepLabels): StepTemplate[] {
  const { resolveKind } = buildStepDefLookup(stepDefs);
  const rawSteps: readonly unknown[] = Array.isArray(rule.steps) ? rule.steps : [];
  return rawSteps.map((raw, idx) => {
    const obj = isObj(raw) ? raw : {};
    const control = asStr(obj["control"]);
    const stepId = asStr(obj["stepId"]);
    const key = stepId ? `${idx}:${stepId}` : `${idx}:${control || "step"}`;

    const allKinds: string[] = [];
    collectNestedKinds(obj, allKinds);
    const codes = new Set<string>();
    for (const k of allKinds) {
      const resolved = resolveKind(k);
      if (resolved) {
        codes.add(resolved.code);
        codes.add(k);
      } else {
        codes.add(k);
      }
    }

    let name = "";
    let multi = false;

    if (control === "loop") {
      multi = true;
      const bodyKinds: string[] = [];
      if (Array.isArray(obj["steps"])) {
        for (const ch of obj["steps"]) collectNestedKinds(ch, bodyKinds);
      }
      const { label } = summarizeKinds(bodyKinds.length ? bodyKinds : allKinds, resolveKind, " ↔ ");
      const maxRounds = asNum(obj["maxRounds"]);
      const base = label || labels.generic(idx + 1);
      name = maxRounds > 0 ? labels.loop(base, maxRounds) : base;
    } else if (control === "parallel") {
      multi = true;
      const bodyKinds: string[] = [];
      if (Array.isArray(obj["steps"])) {
        for (const ch of obj["steps"]) collectNestedKinds(ch, bodyKinds);
      }
      const { label } = summarizeKinds(bodyKinds.length ? bodyKinds : allKinds, resolveKind, " + ");
      name = label ? labels.parallel(label) : labels.generic(idx + 1);
    } else {
      const directKind = asStr(obj["kind"]);
      const resolved = resolveKind(directKind);
      if (resolved) {
        name = resolved.name;
      } else if (allKinds.length > 0) {
        const { label } = summarizeKinds(allKinds, resolveKind, " · ");
        name = label || labels.generic(idx + 1);
      } else {
        name = labels.generic(idx + 1);
      }
    }

    return { key, name, codes, multi };
  });
}

export function findRuleForWork(
  work: AgtWork,
  rules: readonly Rule[],
  tasks: readonly Unit[],
): { rule: Rule; scenarioName: string } | null {
  if (!rules.length) return null;
  const task = tasks.find((u) => asStr(u.properties["code"]) === work.kind || u.uid === work.kind);
  const scenarioId = task ? asStr(task.properties["scenarioId"]) : "";
  if (scenarioId) {
    const byId = rules.find((r) => r.id === scenarioId);
    if (byId) return { rule: byId, scenarioName: byId.name || task?.name || work.scenario || "" };
  }
  if (work.scenario) {
    const byName = rules.find((r) => r.name === work.scenario);
    if (byName) return { rule: byName, scenarioName: byName.name };
  }
  return null;
}

function aggregateRunsState(runs: readonly AgtWorkStep[]): WorkState {
  if (runs.some((r) => r.state === "running")) return "running";
  if (runs.some((r) => r.state === "waiting")) return "waiting";
  if (runs.some((r) => r.state === "paused")) return "paused";
  if (runs.some((r) => r.state === "queued")) return "queued";
  const last = runs[runs.length - 1];
  if (last && isFailedState(last.state)) return last.state;
  return "done";
}

function fallbackProgress(work: AgtWork): ScenarioProgress {
  const closed = isClosedWork(work);
  if (work.scenario_steps && work.scenario_steps.length > 0 && work.steps.length < work.scenario_steps.length) {
    const at = work.scenario_at ?? 0;
    const slots: ScenarioStepSlot[] = work.scenario_steps.map((stepName, idx) => {
      const actual = work.steps[idx];
      if (actual) {
        return {
          key: actual.uid || `sc-${idx}`,
          index: idx + 1,
          name: actual.name || stepName,
          state: actual.state,
          isPlanned: false,
          runs: [actual],
        };
      }
      const pos = idx + 1;
      const state: StepDisplayState = closed
        ? at && pos < at
          ? "done"
          : "skipped"
        : at && pos < at
          ? "done"
          : at && pos === at
            ? "running"
            : "planned";
      return {
        key: `sc-${idx}-${stepName}`,
        index: idx + 1,
        name: stepName,
        state,
        isPlanned: state === "planned" || state === "skipped",
        runs: [],
      };
    });
    return summarizeSlots(slots, work.scenario || null);
  }

  const slots: ScenarioStepSlot[] = work.steps.map((st, idx) => ({
    key: st.uid || st.id || `st-${idx}`,
    index: idx + 1,
    name: st.name,
    state: st.state,
    isPlanned: false,
    runs: [st],
  }));
  return summarizeSlots(slots, work.scenario || null);
}

function summarizeSlots(slots: ScenarioStepSlot[], scenarioName: string | null): ScenarioProgress {
  let completed = 0;
  let currentIndex: number | null = null;
  for (const slot of slots) {
    if (!slot.isPlanned && isDoneState(slot.state as WorkState)) {
      completed += 1;
    }
    if (
      currentIndex === null &&
      (slot.state === "running" || slot.state === "waiting" || slot.state === "paused" || slot.state === "queued")
    ) {
      currentIndex = slot.index;
    }
  }
  return {
    scenarioName,
    slots,
    total: slots.length,
    completed,
    currentIndex,
  };
}

/**
 * Сопоставляет фактические дочерние шаги работы (work.steps) с верхнеуровневыми шагами сценария (rule.steps),
 * чтобы показать все N чёрточек прогресса и полный список шагов (выполненные, текущий и ожидающие).
 */
export function buildScenarioProgress(
  work: AgtWork,
  rules: readonly Rule[],
  tasks: readonly Unit[],
  stepDefs: readonly Unit[],
  labels: ScenarioStepLabels,
): ScenarioProgress {
  const found = findRuleForWork(work, rules, tasks);
  if (!found || !Array.isArray(found.rule.steps) || found.rule.steps.length === 0) {
    return fallbackProgress(work);
  }

  const templates = buildTemplates(found.rule, stepDefs, labels);
  const matchedRuns: AgtWorkStep[][] = templates.map(() => []);
  const unmatched: AgtWorkStep[] = [];
  let cursor = 0;

  for (const actual of work.steps) {
    let target = -1;
    for (let i = cursor; i < templates.length; i++) {
      const tpl = templates[i];
      const bucket = matchedRuns[i];
      if (!tpl || !bucket) continue;
      const alreadyFilledSingle = !tpl.multi && bucket.length > 0;
      if (alreadyFilledSingle) continue;
      if (tpl.codes.has(actual.kind)) {
        target = i;
        break;
      }
    }
    if (target === -1 && cursor < templates.length) {
      // Fallback: match by Russian step name if kind code wasn't resolved
      for (let i = cursor; i < templates.length; i++) {
        const tpl = templates[i];
        const bucket = matchedRuns[i];
        if (!tpl || !bucket) continue;
        const alreadyFilledSingle = !tpl.multi && bucket.length > 0;
        if (alreadyFilledSingle) continue;
        if (tpl.name === actual.name) {
          target = i;
          break;
        }
      }
    }
    const targetBucket = target >= 0 ? matchedRuns[target] : undefined;
    const targetTpl = target >= 0 ? templates[target] : undefined;
    if (targetBucket && targetTpl) {
      targetBucket.push(actual);
      cursor = targetTpl.multi ? target : target + 1;
    } else {
      unmatched.push(actual);
    }
  }

  const closed = isClosedWork(work);
  const slots: ScenarioStepSlot[] = templates.map((tpl, idx) => {
    const runs = matchedRuns[idx] ?? [];
    if (runs.length > 0) {
      const state = aggregateRunsState(runs);
      const displayName = !tpl.multi && runs[0]?.name ? runs[0].name : tpl.name;
      return {
        key: tpl.key,
        index: idx + 1,
        name: displayName,
        state,
        isPlanned: false,
        runs,
      };
    }
    return {
      key: tpl.key,
      index: idx + 1,
      name: tpl.name,
      state: closed ? "skipped" : "planned",
      isPlanned: true,
      runs: [],
    };
  });

  for (const extra of unmatched) {
    slots.push({
      key: extra.uid || extra.id,
      index: slots.length + 1,
      name: extra.name,
      state: extra.state,
      isPlanned: false,
      runs: [extra],
    });
  }

  return summarizeSlots(slots, found.scenarioName || work.scenario || null);
}
