import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { createAction } from "../../../core/api/action";
import { createOperation, createRule, getRule, listRules, putRule } from "../../../core/api/gen/contract";
import type { Operation, OperationRequest, RuleCreate } from "../../../core/api/gen/contract.schemas";
import { ifMatch } from "../../../core/api/request";
import { useT } from "../../../core/i18n/I18n";
import { useText } from "../../../core/i18n/useText";
import { useRefusalText } from "../../../core/i18n/useRefusalText";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { meQuery } from "../../../core/kinds/queries";
import { useNav } from "../../../core/nav/nav";
import { pagePlace } from "../../../core/nav/rulesPage";
import {
  isDone,
  isRunning,
  queue,
  runAfter,
  showJob,
  tally,
  type AfterStep,
  type Job,
  type JobRow,
} from "../../../core/ops/queue";
import { ruleCreator, type LeftRule } from "../../../core/ops/ruleCreator";
import { toast } from "../../../ui/toasts";
import { dropGoneRules } from "../detRule";
import { dropWizard, type WizardDraft } from "./draft";
import { bodyOf } from "./plan";
import { hiddenOf } from "./kindFields";
import { firesOther } from "./groups";
import { lateRuleOf, ownDetRule, ruleOf, withCameras, withMade, writeOf, type Made } from "./rules";
import type { WizardPlan } from "./usePlan";

const RULE_WORD = { record: "det.wz.ruleRecord", alarm: "det.wz.ruleAlarm", custom: "det.wz.ruleOwn" } as const;
/** Правило мастера: строка отчёта и её запрос. */
type RuleStep = { name: string; step: string } & Omit<AfterStep, "row">;
/** Детекторы откатили — их правило больше ничего не слушает. */
const dropMade = async (id: string) => {
  await dropGoneRules([id]);
};
/** Правило один раз, даже если ответ потерялся и строку повторили из отчёта. */
const onceOnly = (canList: boolean) => {
  let left: LeftRule | null = null;
  const create = ruleCreator({
    create: createRule,
    list: async () => (canList ? (await listRules()).items : Promise.reject(new Error("listRules"))),
    put: ({ id, version }, content) => putRule(id, content, ifMatch(version)),
    left: { get: () => left, set: (next) => (left = next) },
  });
  return (content: RuleCreate) => create(content, undefined);
};

/** «Создать»: детекторы — одной операцией, правила — следом. */
export function useCreate() {
  const t = useT();
  const client = useQueryClient();
  const problemText = useProblemText();
  const go = useNav((s) => s.go);
  const [busy, setBusy] = useState(false);
  const { kinds, feature, can } = useSystem();
  const refusalText = useRefusalText();
  const text = useText();
  const rules = feature("autoRules") ? { autoRules: true } : undefined;
  const [start] = useState(() => createAction<OperationRequest, Operation>((body) => createOperation(body, rules)));
  const openRules = { label: t("det.wz.openRules"), run: () => go({ app: "rules" }, { link: true }) };

  /** Правила мастера: у каждого имя для строки отчёта и свой запрос. late — новые детекторы, когда правило слушает
   * только их (событие other); к запуску шага они уже известны. */
  const ruleSteps = ({ rule }: WizardDraft, plan: WizardPlan, late: Map<string, Made> | undefined): RuleStep[] => {
    const { choice, events, fit, withRules, perDetector } = plan;
    if (!choice || !withRules || rule.mode === "none") return [];
    const cameras = fit.map((c) => c.uid);
    const { mode, pick } = rule;
    if (mode === "add") {
      if (!pick) return [];
      const name = plan.rules.find((r) => r.id === pick)?.name ?? t("queue.ruleRow");
      const run = async () => {
        const now = await getRule(pick);
        const next = withCameras(now, events, cameras);
        if (next) await putRule(now.id, next, ifMatch(now.version));
        toast(next ? t("det.wz.ruleAdded", { name: now.name }) : t("det.wz.ruleHas"), openRules);
        return { rule: now.id };
      };
      return [{ name, step: t("det.wz.row.ruleAdd"), run }];
    }
    const steps = mode === "custom" ? (rule.own?.steps ?? []) : [];
    const [first, second] = steps.map((s) => ("action" in s ? s.action : ""));
    const label = fit[0] && kinds.get(fit[0].kind)?.actions?.find((a) => a.id === first)?.label;
    const own = first === "record" ? (second === "alarm" ? "alarm" : "record") : "custom";
    const word =
      mode === "custom" && own === "custom" && label
        ? text(label).toLowerCase()
        : t(RULE_WORD[mode === "custom" ? own : mode]);
    const nameOf = (what: string) => t("det.wz.ruleName", { what, word });
    const login = async () => (await client.query({ ...meQuery, staleTime: "static" })).login;
    const step = (name: string, body: (login: string) => RuleCreate): RuleStep => {
      const create = onceOnly(can("listRules"));
      const run = async () => {
        const { id } = await create(body(await login()));
        return { rule: id, undo: () => dropMade(id) };
      };
      return { name, step: t("det.wz.row.rule"), run };
    };
    /** Правило, которое слушает новые детекторы камер of: какие уже есть. Остальные добавит повтор. */
    const lateStep = (
      name: string,
      of: readonly string[],
      made: ReadonlyMap<string, Made>,
      body: (login: string, made: readonly Made[]) => RuleCreate,
    ): RuleStep => {
      const create = onceOnly(can("listRules"));
      const heard = new Set<string>();
      let id: string | undefined;
      const fresh = () => of.flatMap((uid) => made.get(uid) ?? []).filter((m) => !heard.has(m.detector));
      const run = async () => {
        const now = fresh();
        let undo: (() => Promise<void>) | undefined;
        if (id === undefined) {
          const rule = (id = (await create(body(await login(), now))).id);
          undo = () => dropMade(rule);
        } else if (now.length) {
          const was = await getRule(id);
          await putRule(was.id, withMade(was, now), ifMatch(was.version));
          undo = async () => {
            const rule = await getRule(was.id);
            await putRule(rule.id, { ...writeOf(rule), triggers: was.triggers }, ifMatch(rule.version));
          };
        }
        for (const m of now) heard.add(m.detector);
        const part = heard.size < of.length;
        return {
          rule: id,
          ...(undo && { undo }),
          ...(part && { note: t("det.wz.heard", { n: heard.size, of: of.length }) }),
        };
      };
      return {
        name,
        step: t("det.wz.row.rule"),
        run,
        // Правило уже есть, а детектор не создан и повтором — строка остаётся «применено» и говорит, скольких не хватает
        ready: () => id !== undefined || fresh().length > 0,
        // Сервер создал детектор, но не назвал его — правило можно создать руками
        why: ({ items }) =>
          t(items.some((i) => i.state === "ok" && !i.createdId) ? "det.wz.ownMiss" : "det.wz.noDetector"),
        more: () => id !== undefined && heard.size < of.length,
      };
    };
    return events.flatMap(({ event, match, label }) => {
      // Событий несколько — в имени ещё и событие, иначе правила не различить
      const name = nameOf(events.length > 1 ? `${choice.name}: ${label}` : choice.name);
      const base = (login: string) => ({
        name,
        owner: login,
        kind: fit[0]?.kind ?? "",
        event: { event, match },
        cameras,
      });
      if (!late) return step(name, (login) => ruleOf(base(login), rule));
      // Правил столько, сколько детекторов: в имени камера, и она первая — конец длинного имени дерево обрежет
      if (perDetector)
        return fit.map((c) => {
          const own = nameOf(`${c.name}: ${choice.name}`);
          return lateStep(own, [c.uid], late, (login, made) => lateRuleOf({ ...base(login), name: own }, rule, made));
        });
      return lateStep(name, cameras, late, (login, made) => lateRuleOf(base(login), rule, made));
    });
  };

  /** Отчёта на экране нет: место в шапке заняла другая операция. Отказ говорит уведомление, из него же — отчёт. */
  const tell = (job: Job) => {
    const show = () => (isRunning(queue.getState().job) ? toast(t("queue.busy")) : queue.setState({ job, open: true }));
    const again = isDone(job) ? { label: t("queue.report"), run: () => void show() } : undefined;
    for (const { name, own } of job.rows)
      if (own?.state === "fail" || own?.state === "cancel")
        toast(t("det.wz.ruleLost", { name, reason: own.note ?? refusalText(own.error) }), again);
    const { ok, failed } = job.operation;
    if (failed) toast(t("det.wz.partly", { ok, failed }), again);
  };

  const create = async (draft: WizardDraft, plan: WizardPlan) => {
    const { choice, fit, kind } = plan;
    if (!choice || busy) return;
    setBusy(true);
    // Скрытое зависимое поле (доля шума у «Звук пропал») к серверу не идёт
    const hidden = hiddenOf(plan.schema, choice, draft.values);
    const sent = {
      ...draft,
      values: Object.fromEntries(Object.entries(draft.values).filter(([k]) => !hidden.includes(k))),
    };
    try {
      const operation = await start({
        items: fit.map((c) => ({ uid: c.uid, createUnit: bodyOf(choice, kind.kind, c, sent, plan.world) })),
        expectedVersions: {},
        wait: true,
      });
      dropWizard();
      // Событие other поднимает любой детектор камеры, а правило этого детектора (прототип 153) ждёт его uid:
      // такие правила идут после операции. Остальным ждать создания детекторов незачем
      const other = (firesOther(choice) && draft.rule.mode !== "add") || ownDetRule(draft.rule, plan);
      const late = other ? new Map<string, Made>() : undefined;
      const take = ({ items }: Operation) => {
        for (const { state, targetId, createdId } of items)
          if (state === "ok" && createdId) late?.set(targetId, { camera: targetId, detector: createdId });
      };
      const steps = ruleSteps(draft, plan, late);
      const names = new Map(fit.map((c) => [c.uid, c.name]));
      const title = t("det.wz.title");
      const rows: JobRow[] = [
        ...operation.items.map(({ targetId, index }) => ({
          uid: targetId,
          name: names.get(targetId) ?? targetId,
          step: t("det.wz.row.det"),
          item: index,
        })),
        ...steps.map(({ name, step }) => ({ uid: "", name, step, own: { state: "wait" as const }, rule: {} })),
      ];
      const after = steps.map(({ run, ready, why, more }, i) => ({
        row: operation.items.length + i,
        // Список правил устарел и после повтора из отчёта: повтор зовёт этот же шаг
        run: () => run().finally(() => void client.invalidateQueries({ queryKey: ["rules"] })),
        // Повтор неудачных детекторов приносит новые uid: правило берёт и их
        ready: (op: Operation) => {
          take(op);
          return ready?.(op) ?? true;
        },
        ...(why && { why }),
        ...(more && { more }),
      }));
      const begun = { title, operation, rows, after };
      const tracking = showJob(begun);
      const ruled = other ? tracking.then((op) => runAfter({ ...begun, operation: op })) : runAfter(begun);
      const done = await tracking.catch(async (e: unknown) => {
        // За операцией больше не следим, а правило шло само по себе: его отказ сказать надо
        if (!other) tell((await ruled).job);
        throw e;
      });
      const job = { ...(await ruled).job, operation: done };
      const { ok, kept, fail, cancel } = tally(job);
      const made = job.rows.filter((r) => r.rule?.id && r.own?.state === "ok");
      // Не удалось хоть что-то — отчёт открывается сам и называет причину: уведомление гаснет раньше, чем его прочтут
      if (fail + cancel > 0) {
        if (queue.getState().job?.operation.id === done.id) queue.setState({ open: true });
        else tell(job);
      } else {
        const [one] = made;
        // Как в старой: одно правило — по имени, и «Открыть» ведёт к нему
        if (one?.rule?.id && draft.rule.mode !== "add") {
          const { id } = one.rule;
          toast(made.length > 1 ? t("det.wz.rulesMade", { n: made.length }) : t("rules.created", { name: one.name }), {
            label: t("det.wz.openRules"),
            run: () => go(pagePlace({ type: "rule", id }), { link: true }),
          });
        }
        // ok считает и правила, а уведомление — о детекторах
        const dets = ok - job.rows.filter((r) => r.own).length;
        if (dets > 0 || !kept) toast(t("det.wz.made", { n: dets }));
        if (kept) toast(t("queue.accepted", { n: kept }));
      }
      void client.invalidateQueries({ queryKey: ["tree"] });
      for (const { uid } of fit) void client.invalidateQueries({ queryKey: ["unit", uid] });
    } catch (e) {
      toast(problemText(e));
    } finally {
      setBusy(false);
    }
  };
  return { busy, create };
}
