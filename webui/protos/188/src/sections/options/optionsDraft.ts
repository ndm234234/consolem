import type { QueryClient } from "@tanstack/react-query";
import { getAccessPolicy, patchAccessPolicy } from "../../core/api/gen/contract";
import type { AccessPolicy, Unit } from "../../core/api/gen/contract.schemas";
import { ApiError } from "../../core/api/problem";
import { ifMatch } from "../../core/api/request";
import { withValue, type Draft } from "../../core/draft/draft";
import { addSteps, drafts, dropSteps, replaceStep, type DraftStep } from "../../core/draft/drafts";
import { referenceQuery } from "../../core/kinds/queries";
import { SETTINGS, type Setting } from "./settings";
import { policyPatch, policyValue, same } from "./values";

/** Владелец шагов политики входа в черновике: она одна на систему и не объект. */
export const POLICY_OWNER = "accessPolicy";
export const POLICY_KEY = ["access", "policy"];
const POLICY_STEP = "patchAccessPolicy";

/** Домен, каким он станет: правки поверх того, что на сервере. */
export const withDraft = (unit: Unit, draft: Draft | undefined): Unit =>
  (draft?.edits ?? []).reduce((u, e) => withValue(u, e.path, e.value), unit);

/** Что меняет шаг политики. */
const editOf = (step: DraftStep) => ({
  setting: SETTINGS.find((s) => s.id === step.item.params?.["setting"]),
  value: step.item.params?.["value"],
});
export const settingOfStep = (step: DraftStep) => editOf(step).setting;
/** Политика входа, какой она станет. */
export const withSteps = (policy: AccessPolicy | undefined, steps: readonly DraftStep[] = []) =>
  policy &&
  steps.reduce<AccessPolicy>((now, step) => {
    const { setting, value } = editOf(step);
    return setting ? { ...now, ...policyPatch(setting, value, now) } : now;
  }, policy);

interface Words {
  label: string;
  /** Значение словами */
  text: (value: unknown) => string;
}
/** Записать поле политики поверх свежей: чужие поля остаются. */
async function write(client: QueryClient, setting: Setting, value: unknown, now: AccessPolicy) {
  const next = await patchAccessPolicy(policyPatch(setting, value, now), ifMatch(now.version));
  client.setQueryData(POLICY_KEY, next);
  // Длину и сложность пароля мастер пользователя и окна пароля берут из справочника
  void client.invalidateQueries({ queryKey: referenceQuery.queryKey });
}
function stepOf(client: QueryClient, setting: Setting, from: unknown, value: unknown, words: Words): DraftStep {
  const step: DraftStep = {
    owner: POLICY_OWNER,
    step: 0,
    op: POLICY_STEP,
    item: { uid: POLICY_OWNER, params: { setting: setting.id, value } },
    label: words.label,
    was: words.text(from),
    result: words.text(value),
    // Политика — не объект: в операцию не входит, свой запрос уходит после правок доменов
    alone: true,
    late: true,
    send: async () => {
      const now = await getAccessPolicy();
      const read = policyValue(setting, now) ?? setting.initial;
      if (!same(read, from) && !same(read, value)) {
        // Другой администратор успел изменить это же поле: план покажет новое «Было», и человек решит снова
        client.setQueryData(POLICY_KEY, now);
        replaceStep(step, stepOf(client, setting, read, value, words));
        throw new ApiError(412, { code: "VERSION_MISMATCH", message: "" });
      }
      await write(client, setting, value, now);
      return async () => {
        const later = await getAccessPolicy();
        if (!same(policyValue(setting, later) ?? setting.initial, value))
          throw new ApiError(412, { code: "VERSION_MISMATCH", message: "" });
        await write(client, setting, from, later);
      };
    },
  };
  return step;
}
/** Правка политики входа — шаг в плане. Вернули прежнее значение — шага нет. */
export function editPolicy(client: QueryClient, setting: Setting, value: unknown, words: Words) {
  const policy = client.getQueryData<AccessPolicy>(POLICY_KEY);
  if (!policy) return;
  const was = drafts.getState().steps[POLICY_OWNER]?.find((s) => editOf(s).setting?.id === setting.id);
  const from = policyValue(setting, policy) ?? setting.initial;
  if (same(from, value)) {
    if (was) dropSteps([was]);
    return;
  }
  const next = stepOf(client, setting, from, value, words);
  if (was) replaceStep(was, next);
  else addSteps(POLICY_OWNER, [next]);
}
