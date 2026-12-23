import type { QueryClient } from "@tanstack/react-query";
import { createStore } from "zustand/vanilla";
import { getAccessPolicy, patchAccessPolicy } from "../../core/api/gen/contract";
import type { AccessPolicy, Unit } from "../../core/api/gen/contract.schemas";
import { ApiError } from "../../core/api/problem";
import { ifMatch } from "../../core/api/request";
import { withValue, type Draft } from "../../core/draft/draft";
import { addSteps, drafts, dropSteps, replaceStep, startSending, type DraftStep } from "../../core/draft/drafts";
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

interface Words {
  label: string;
  /** Значение словами */
  text: (value: unknown) => string;
}
/** Что меняет шаг политики. */
function editOf({ item: { params = {} } }: DraftStep) {
  const { setting, value, from, words } = params;
  return { setting: SETTINGS.find((s) => s.id === setting), value, from, words: words as Words };
}
/** Правка этой опции, которая ждёт в плане. */
const waiting = (setting: Setting) =>
  drafts.getState().steps[POLICY_OWNER]?.find((s) => editOf(s).setting?.id === setting.id);
const valueIn = (policy: AccessPolicy, setting: Setting) => policyValue(setting, policy) ?? setting.initial;
/** Значения, которые сейчас уходят на сервер, по опциям: новая правка идёт уже поверх них. */
const writing = createStore<Readonly<Record<string, { value: unknown }>>>(() => ({}));

export const settingOfStep = (step: DraftStep) => editOf(step).setting;
/** Политика входа, какой она станет. */
export const withSteps = (policy: AccessPolicy | undefined, steps: readonly DraftStep[] = []) =>
  policy &&
  steps.reduce<AccessPolicy>((now, step) => {
    const { setting, value } = editOf(step);
    return setting ? { ...now, ...policyPatch(setting, value, now) } : now;
  }, policy);

/** Записать поле политики поверх свежей: чужие поля остаются. */
async function write(client: QueryClient, setting: Setting, value: unknown, now: AccessPolicy) {
  const next = await patchAccessPolicy(policyPatch(setting, value, now), ifMatch(now.version));
  client.setQueryData(POLICY_KEY, next);
  // Длину и сложность пароля мастер пользователя и окна пароля берут из справочника
  void client.invalidateQueries({ queryKey: referenceQuery.queryKey });
}
const changed = () => new ApiError(412, { code: "VERSION_MISMATCH", message: "" });
function stepOf(client: QueryClient, setting: Setting, from: unknown, value: unknown, words: Words): DraftStep {
  return {
    owner: POLICY_OWNER,
    step: 0,
    op: POLICY_STEP,
    item: { uid: POLICY_OWNER, params: { setting: setting.id, value, from, words } },
    label: words.label,
    was: words.text(from),
    result: words.text(value),
    // Политика — не объект: в операцию не входит, свой запрос уходит после правок доменов
    alone: true,
    late: true,
    send: async () => {
      // «Повторить» в отчёте держит прежний шаг, а в черновике уже новый: «Было» — у него
      const mine = waiting(setting);
      const was = mine && same(editOf(mine).value, value) ? editOf(mine).from : from;
      const end = startSending(POLICY_OWNER, [{ path: [setting.id], from: was, to: value }]);
      writing.setState({ [setting.id]: { value } });
      let saved = was;
      try {
        const now = await getAccessPolicy();
        saved = valueIn(now, setting);
        if (!same(saved, was) && !same(saved, value)) {
          // Другой администратор успел изменить это же поле: план покажет новое «Было», и человек решит снова
          client.setQueryData(POLICY_KEY, now);
          throw changed();
        }
        await write(client, setting, value, now);
        saved = value;
      } finally {
        writing.setState((s) => Object.fromEntries(Object.entries(s).filter(([id]) => id !== setting.id)), true);
        end();
        const left = waiting(setting);
        if (left) rebase(client, left, saved);
      }
      return async () => {
        const later = await getAccessPolicy();
        if (!same(valueIn(later, setting), value)) throw changed();
        await write(client, setting, was, later);
      };
    },
  };
}
/** Шаг против того, что на сервере сейчас. Там уже это значение — шаг не нужен. */
function rebase(client: QueryClient, step: DraftStep, now: unknown) {
  const { setting, value, from, words } = editOf(step);
  if (!setting) return;
  if (same(now, value)) dropSteps([step]);
  else if (!same(now, from)) replaceStep(step, stepOf(client, setting, now, value, words));
}
/** Перед планом: «Было» — то, что на сервере сейчас. */
export async function refreshPolicy(client: QueryClient) {
  if (!drafts.getState().steps[POLICY_OWNER]?.length) return;
  const now = await getAccessPolicy();
  client.setQueryData(POLICY_KEY, now);
  for (const step of drafts.getState().steps[POLICY_OWNER] ?? []) {
    const { setting } = editOf(step);
    if (setting && !writing.getState()[setting.id]) rebase(client, step, valueIn(now, setting));
  }
}
/** Правка политики входа — шаг в плане. Вернули прежнее значение — шага нет. */
export function editPolicy(client: QueryClient, setting: Setting, value: unknown, words: Words) {
  const policy = client.getQueryData<AccessPolicy>(POLICY_KEY);
  if (!policy) return;
  const was = waiting(setting);
  const sent = writing.getState()[setting.id];
  const from = sent ? sent.value : valueIn(policy, setting);
  if (same(from, value)) {
    if (was) dropSteps([was]);
    return;
  }
  const next = stepOf(client, setting, from, value, words);
  if (was) replaceStep(was, next);
  else addSteps(POLICY_OWNER, [next]);
}
