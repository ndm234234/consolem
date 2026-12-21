import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { createAction } from "../../../core/api/action";
import { createOperation, createRule, getRule, putRule } from "../../../core/api/gen/contract";
import type { Operation, OperationRequest } from "../../../core/api/gen/contract.schemas";
import { ifMatch } from "../../../core/api/request";
import { useT } from "../../../core/i18n/I18n";
import { useText } from "../../../core/i18n/useText";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { meQuery } from "../../../core/kinds/queries";
import { useNav } from "../../../core/nav/nav";
import { pagePlace } from "../../../core/nav/rulesPage";
import { track } from "../../../core/ops/queue";
import { toast } from "../../../ui/toasts";
import { dropWizard, type WizardDraft } from "./draft";
import { bodyOf } from "./plan";
import { hiddenOf } from "./kindFields";
import { firesOther } from "./groups";
import { lateRuleOf, ownDetRule, ruleOf, withCameras, type Made } from "./rules";
import type { WizardPlan } from "./usePlan";

const RULE_WORD = { record: "det.wz.ruleRecord", alarm: "det.wz.ruleAlarm", custom: "det.wz.ruleOwn" } as const;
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

  /** late — новые детекторы, когда правило слушает только их (событие other); нет — правило по камерам. */
  const makeRules = async ({ rule }: WizardDraft, plan: WizardPlan, late?: readonly Made[]) => {
    const { choice, events, fit, withRules, perDetector } = plan;
    if (!choice || !withRules || rule.mode === "none") return;
    const cameras = fit.map((c) => c.uid);
    if (rule.mode === "add") {
      if (!rule.pick) return;
      const now = await getRule(rule.pick);
      const next = withCameras(now, events, cameras);
      if (!next) {
        toast(t("det.wz.ruleHas"));
        return;
      }
      await putRule(now.id, next, ifMatch(now.version));
      toast(t("det.wz.ruleAdded", { name: now.name }), openRules);
      return;
    }
    const { login } = await client.query({ ...meQuery, staleTime: "static" });
    const steps = rule.mode === "custom" ? (rule.own?.steps ?? []) : [];
    const [first, second] = steps.map((s) => ("action" in s ? s.action : ""));
    const label = plan.fit[0] && kinds.get(plan.fit[0].kind)?.actions?.find((a) => a.id === first)?.label;
    const own = first === "record" ? (second === "alarm" ? "alarm" : "record") : "custom";
    const word =
      rule.mode === "custom" && own === "custom" && label
        ? text(label).toLowerCase()
        : t(RULE_WORD[rule.mode === "custom" ? own : rule.mode]);
    const nameOf = (what: string) => t("det.wz.ruleName", { what, word });
    const names = new Map(fit.map((c) => [c.uid, c.name]));
    const bodies = events.flatMap(({ event, match, label }) => {
      // Событий несколько — в имени ещё и событие, иначе правила не различить
      const name = nameOf(events.length > 1 ? `${choice.name}: ${label}` : choice.name);
      const base = { name, owner: login, kind: fit[0]?.kind ?? "", event: { event, match }, cameras };
      if (!late) return ruleOf(base, rule);
      // Правил столько, сколько детекторов: в имени камера, и она первая — конец длинного имени дерево обрежет
      if (perDetector)
        return late.map((one) =>
          lateRuleOf({ ...base, name: nameOf(`${names.get(one.camera) ?? ""}: ${choice.name}`) }, rule, [one]),
        );
      return late.length ? lateRuleOf(base, rule, late) : [];
    });
    const made = [];
    for (const body of bodies) made.push(await createRule(body));
    const [one] = made;
    if (!one) return;
    // Как в старой: одно правило — по имени, и «Открыть» ведёт к нему
    toast(made.length > 1 ? t("det.wz.rulesMade", { n: made.length }) : t("rules.created", { name: one.name }), {
      label: t("det.wz.openRules"),
      run: () => go(pagePlace({ type: "rule", id: one.id }), { link: true }),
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
      const rules = (late?: readonly Made[]) =>
        makeRules(draft, plan, late)
          .catch((e: unknown) => toast(problemText(e)))
          .finally(() => void client.invalidateQueries({ queryKey: ["rules"] }));
      // Событие правила стоит на камере: ждать создания детекторов ему незачем.
      // Кроме события other: его поднимает любой детектор камеры — правило ждёт новых детекторов
      // Правило этого детектора (прототип 153) ждёт uid нового детектора — тоже после операции
      const own = ownDetRule(draft.rule, plan);
      const other = (firesOther(choice) && draft.rule.mode !== "add") || own;
      if (!other) void rules();
      const names = new Map(fit.map((c) => [c.uid, c.name]));
      const done = await track(t("det.wz.title"), operation, names);
      const { ok, failed } = done;
      if (other) {
        const made = done.items.flatMap(({ state, targetId, createdId }) =>
          state === "ok" && createdId ? [{ camera: targetId, detector: createdId }] : [],
        );
        // Нет нового детектора на сервере — правила нет: мастер говорит об этом, а не молчит
        if (own && !made.length) {
          if (ok) toast(t("det.wz.ownMiss"));
        } else void rules(made);
      }
      toast(failed ? t("det.wz.partly", { ok, failed }) : t("det.wz.made", { n: ok }));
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
