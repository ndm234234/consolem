import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { createAction } from "../../../core/api/action";
import { createOperation, createRule, getRule, putRule } from "../../../core/api/gen/contract";
import type { Operation, OperationRequest, RuleCreate } from "../../../core/api/gen/contract.schemas";
import { ifMatch } from "../../../core/api/request";
import { useT } from "../../../core/i18n/I18n";
import { useText } from "../../../core/i18n/useText";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { meQuery } from "../../../core/kinds/queries";
import { useNav } from "../../../core/nav/nav";
import { pagePlace } from "../../../core/nav/rulesPage";
import { queue, runAfter, showJob, type AfterStep, type JobRow } from "../../../core/ops/queue";
import { toast } from "../../../ui/toasts";
import { dropWizard, type WizardDraft } from "./draft";
import { bodyOf } from "./plan";
import { hiddenOf } from "./kindFields";
import { firesOther } from "./groups";
import { lateRuleOf, ownDetRule, ruleOf, withCameras, type Made } from "./rules";
import type { WizardPlan } from "./usePlan";

const RULE_WORD = { record: "det.wz.ruleRecord", alarm: "det.wz.ruleAlarm", custom: "det.wz.ruleOwn" } as const;
/** Правило мастера: строка отчёта и её запрос. */
interface RuleStep {
  name: string;
  step: string;
  run: (spoil?: boolean) => ReturnType<AfterStep["run"]>;
  ready?: () => boolean;
}
/** Заглушка прототипа: с ?state=rule-refused последнее правило один раз уходит негодным, и сервер отказывает сам. */
function refuseLast(steps: readonly RuleStep[]): readonly RuleStep[] {
  const last = steps.at(-1);
  if (!last || new URLSearchParams(location.search).get("state") !== "rule-refused") return steps;
  let tried = false;
  const run = () => {
    const first = !tried;
    tried = true;
    return last.run(first);
  };
  return [...steps.slice(0, -1), { ...last, run }];
}
/** Негодное правило: событий несколько, а связки нет; событие одно — нет действий. */
const spoiled = ({ whenLogic, ...rule }: RuleCreate): RuleCreate => (whenLogic ? rule : { ...rule, steps: [] });

/** «Создать»: детекторы — одной операцией, правила — следом. */
export function useCreate() {
  const t = useT();
  const client = useQueryClient();
  const problemText = useProblemText();
  const go = useNav((s) => s.go);
  const [busy, setBusy] = useState(false);
  const { kinds, feature } = useSystem();
  const text = useText();
  const rules = feature("autoRules") ? { autoRules: true } : undefined;
  const [start] = useState(() => createAction<OperationRequest, Operation>((body) => createOperation(body, rules)));
  const openRules = { label: t("det.wz.openRules"), run: () => go({ app: "rules" }, { link: true }) };

  /** Правила мастера: у каждого имя для строки отчёта и свой запрос. late — новые детекторы, когда правило слушает
   * только их (событие other); к запуску шага они уже известны. */
  const ruleSteps = async (
    { rule }: WizardDraft,
    plan: WizardPlan,
    late: Map<string, Made> | undefined,
  ): Promise<RuleStep[]> => {
    const { choice, events, fit, withRules, perDetector } = plan;
    if (!choice || !withRules || rule.mode === "none") return [];
    const cameras = fit.map((c) => c.uid);
    const { mode, pick } = rule;
    if (mode === "add") {
      if (!pick) return [];
      const { name } = await getRule(pick).catch(() => ({ name: t("queue.ruleRow") }));
      const run = async () => {
        const now = await getRule(pick);
        const next = withCameras(now, events, cameras);
        if (next) await putRule(now.id, next, ifMatch(now.version));
        toast(next ? t("det.wz.ruleAdded", { name: now.name }) : t("det.wz.ruleHas"), openRules);
        return { rule: now.id };
      };
      return [{ name, step: t("det.wz.step.ruleAdd"), run }];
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
    const step = (name: string, body: (login: string) => RuleCreate, ready?: () => boolean): RuleStep => ({
      name,
      step: t("det.wz.step.rule"),
      ...(ready && { ready }),
      run: async (spoil) => {
        const { login } = await client.query({ ...meQuery, staleTime: "static" });
        const rule = body(login);
        return { rule: (await createRule(spoil ? spoiled(rule) : rule)).id };
      },
    });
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
          const made = () => [late.get(c.uid)].filter((m) => m !== undefined);
          return step(
            own,
            (login) => lateRuleOf({ ...base(login), name: own }, rule, made()),
            () => late.has(c.uid),
          );
        });
      return step(
        name,
        (login) => lateRuleOf(base(login), rule, [...late.values()]),
        () => late.size > 0,
      );
    });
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
      const steps = refuseLast(await ruleSteps(draft, plan, late));
      const names = new Map(fit.map((c) => [c.uid, c.name]));
      const title = t("det.wz.title");
      const rows: JobRow[] = [
        ...operation.items.map(({ targetId, index }) => ({
          uid: targetId,
          name: names.get(targetId) ?? targetId,
          step: t("det.wz.step.det"),
          item: index,
        })),
        ...steps.map(({ name, step }) => ({ uid: "", name, step, own: { state: "wait" as const }, rule: {} })),
      ];
      const after = steps.map(({ run, ready }, i) => ({
        row: operation.items.length + i,
        run: () => run(),
        // Повтор неудачных детекторов приносит новые uid: правило берёт и их
        ready: (op: Operation) => {
          take(op);
          return ready?.() ?? true;
        },
      }));
      const begun = { title, operation, rows, after };
      const tracking = showJob(begun);
      const [done, { job }] = await Promise.all([
        tracking,
        other ? tracking.then((op) => runAfter({ ...begun, operation: op })) : runAfter(begun),
      ]);
      void client.invalidateQueries({ queryKey: ["rules"] });
      const { ok, failed } = done;
      const made = job.rows.filter((r) => r.rule?.id && r.own?.state === "ok");
      const lost = job.rows.some((r) => r.own && r.own.state !== "ok");
      // Не удалось хоть что-то — отчёт открывается сам и называет причину: уведомление гаснет раньше, чем его прочтут
      if (failed || lost) queue.setState({ open: true });
      else {
        const [one] = made;
        // Как в старой: одно правило — по имени, и «Открыть» ведёт к нему
        if (one?.rule?.id && draft.rule.mode !== "add") {
          const { id } = one.rule;
          toast(made.length > 1 ? t("det.wz.rulesMade", { n: made.length }) : t("rules.created", { name: one.name }), {
            label: t("det.wz.openRules"),
            run: () => go(pagePlace({ type: "rule", id }), { link: true }),
          });
        }
        toast(t("det.wz.made", { n: ok }));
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
