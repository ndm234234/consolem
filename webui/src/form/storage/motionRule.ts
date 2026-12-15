import type { QueryClient } from "@tanstack/react-query";
import { deleteObjects, getRule } from "../../core/api/gen/contract";
import type { Rule, RuleCreate, Unit } from "../../core/api/gen/contract.schemas";
import { makeRule } from "../../core/api/newRule";
import type { DraftStep } from "../../core/draft/drafts";
import type { useT } from "../../core/i18n/I18n";
import { meQuery } from "../../core/kinds/queries";
import type { System } from "../../core/kinds/system";
import { nav } from "../../core/nav/nav";
import { rulesQuery } from "../../core/rules";
import { toast } from "../../ui/toasts";
import { canMotionRule, motionRuleOf } from "./motionRuleBody";
import { recordsMotion } from "./rules";
import { rulePlace } from "./rulePlace";

// ── Правило записи по движению, которое заводит консоль ──
// Сервер с возможностью autoRules заводит правило сам (флаг autoRules у операции). Без неё правило создаёт консоль, как
// старая (js/storage.js, js/device-plan.js): шагом createRule той же операции, если система объявила ruleSteps, иначе —
// запросом POST /rules после операции, и только когда она прошла.

export { canMotionRule, motionRuleOf };

/** op шага «Добавить: правило» в черновике камеры. */
export const MOTION_RULE = "motionRule";
type T = ReturnType<typeof useT>;

/** Тост старой: «Консоль создала правило: «…»» с «Открыть». */
export function sayMade(t: T, rule: Pick<Rule, "id" | "name">) {
  toast(t("rec.rule.made", { name: rule.name }), {
    label: t("rec.rule.open"),
    run: () => nav.getState().go(rulePlace(rule.id), { link: true }),
    secs: 12,
  });
}

/** Создать правило после операции и сказать об этом. */
export async function makeMotionRule(system: System, client: QueryClient, t: T, body: RuleCreate): Promise<Rule> {
  const made = await makeRule(system, body);
  await client.invalidateQueries({ queryKey: rulesQuery.queryKey });
  sayMade(t, made);
  return made;
}

/**
 * Шаг черновика камеры «Добавить: правило «… — запись по движению»» — по возможностям системы. page — страница, где его
 * завели, если это не камера (таблица камер хранилища): строка плана тогда с именем камеры, как в старой.
 */
export function motionRuleStep(
  system: System,
  client: QueryClient,
  t: T,
  camera: Unit,
  owner: string,
  page?: string,
): DraftStep {
  const name = t("rec.motion.ruleName", { name: camera.name });
  const add = t("rec.motion.addRule", { name });
  const there = page !== undefined && page !== camera.uid;
  const base = {
    owner: camera.uid,
    op: MOTION_RULE,
    step: -2,
    ...(there && { page }),
    label: there ? t("plan.inner", { name: camera.name, field: add }) : add,
    was: "—",
  };
  // Правило заводит сервер после правки камеры: правка — то же имя
  if (system.feature("autoRules"))
    return {
      ...base,
      item: { uid: camera.uid, patch: { name: camera.name } },
      version: camera.version,
      result: t("rec.rule.byServer"),
    };
  const body = motionRuleOf(system, { name, owner, cameras: [camera] });
  if (system.feature("ruleSteps"))
    return { ...base, item: { uid: camera.uid, createRule: body }, result: t("rec.rule.byConsole") };
  // «Отменить» операции это правило не удаляет — как в старой
  return {
    ...base,
    item: { uid: camera.uid },
    alone: true,
    late: true,
    noUndo: true,
    result: t("rec.rule.afterOp"),
    send: async () => {
      await makeMotionRule(system, client, t, body);
      return undefined;
    },
  };
}

/**
 * Шаг createRule прошёл, а правка режима камеры в той же операции — нет: правило осталось бы у камеры, которая по движению
 * не пишет. Сервер шаги не связывает — консоль удаляет такое правило сама, как старая (camRecRulesDrop). Правила уже нет —
 * удалять нечего.
 */
export const dropMadeRules =
  (client: QueryClient, t: T) =>
  async (ids: readonly string[]): Promise<void> => {
    const rules = (await Promise.allSettled(ids.map((id) => getRule(id)))).flatMap((r) =>
      r.status === "fulfilled" ? [r.value] : [],
    );
    if (!rules.length) return;
    try {
      const { done, failed } = await deleteObjects({
        idempotencyKey: crypto.randomUUID(),
        items: rules.map(({ id, version }) => ({ id, version })),
      });
      if (done.length) toast(t("rec.rule.dropped"));
      for (const { id } of failed)
        toast(t("rec.rule.notDropped", { name: rules.find((r) => r.id === id)?.name ?? id }));
    } catch {
      for (const { name } of rules) toast(t("rec.rule.notDropped", { name }));
    }
    void client.invalidateQueries({ queryKey: rulesQuery.queryKey });
  };

/** Есть ли правило, которое уже пишет камеру по движению (её саму, папку, сервер, домен). */
export async function hasMotionRule(client: QueryClient, camera: Unit): Promise<boolean> {
  const rules = await client.query({ ...rulesQuery, staleTime: 30_000 });
  const { serverId } = camera.properties;
  const places = new Set(
    [camera.uid, camera.parentId, camera.domainId, serverId, ...(camera.folders ?? [])].filter(
      (x): x is string => typeof x === "string",
    ),
  );
  return rules.some((r) => recordsMotion(r, camera.uid, places));
}

/** Кто правило заводит: login текущего пользователя. */
export async function ownerLogin(client: QueryClient): Promise<string> {
  return (await client.query({ ...meQuery, staleTime: 60_000 })).login;
}
