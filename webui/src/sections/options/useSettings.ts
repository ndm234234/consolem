import { useMutation, useMutationState, useQuery, useQueryClient } from "@tanstack/react-query";
import { getAccessPolicy, patchAccessPolicy, patchUnit } from "../../core/api/gen/contract";
import type { AccessPolicy, Unit } from "../../core/api/gen/contract.schemas";
import { ifMatch } from "../../core/api/request";
import { useDomainChoice, useDomains } from "../../core/domain/domain";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { referenceQuery } from "../../core/kinds/queries";
import { useSystem } from "../../core/kinds/SystemProvider";
import { unitKey } from "../../core/units/queries";
import { asFields } from "../../form/schema";
import { toast } from "../../ui/toasts";
import type { Setting } from "./settings";
export { isOffline } from "./values";
import { policyPatch, relist, schemaOf, unitPatch, valueOf } from "./values";

const POLICY = ["access", "policy"];
const OPTIONS = ["options"];

export function usePolicy(): AccessPolicy | undefined {
  const { can } = useSystem();
  return useQuery({ queryKey: POLICY, enabled: can("getAccessPolicy"), queryFn: () => getAccessPolicy() }).data;
}

/** Домены, выбранные в рельсе. */
export function useShownDomains(): readonly Unit[] {
  const choice = useDomainChoice();
  return (useDomains().data ?? []).filter((d) => choice === null || d.uid === choice);
}

export function useDomainSchema() {
  const { kinds } = useSystem();
  const domains = useDomains().data ?? [];
  return asFields(kinds.get(domains[0]?.kind ?? "domain")?.schema);
}

interface Change {
  setting: Setting;
  /** Кому что записать; у политики — одна запись. Домен — такой, каким его показывала строка */
  values: readonly (readonly [Unit, unknown])[];
  /** «Длина пароля: 8 — «Домен 1»»; нет — это отмена */
  done?: string;
}

/** Правки опции, которые идут или ждут очереди. Чья правка, говорит она сама: «Обзор…» у папки пишет и соседние опции. */
const usePending = (id: string) =>
  useMutationState({
    filters: { mutationKey: OPTIONS, status: "pending" },
    select: (m) => m.state.variables as Change,
  }).filter((c) => c.setting.id === id);
export const useSaving = (id: string) => usePending(id).length > 0;

/** Домены для строки опции. Запись меняет их по одному, а строка — один раз: пока запись идёт, она прежняя. */
export function useRowDomains(id: string): readonly Unit[] {
  const shown = new Map<string, Unit>();
  for (const [unit] of usePending(id).flatMap((c) => c.values)) if (!shown.has(unit.uid)) shown.set(unit.uid, unit);
  return useShownDomains().map((d) => shown.get(d.uid) ?? d);
}

/** Запись сразу, с «Отменить». Правки идут по очереди: следующая — с версией, которую вернула прежняя. */
export function useSave() {
  const t = useT();
  const problem = useProblemText();
  const client = useQueryClient();
  const domain = useDomainSchema();
  const save = useMutation({
    scope: { id: "options" },
    mutationKey: OPTIONS,
    /** Возвращает прежние значения — для «Отменить». Берёт их здесь: пока правка ждала очереди, прежняя их сменила */
    mutationFn: async ({ setting, values, done }: Change): Promise<Change["values"]> => {
      if (setting.policy) {
        const now = client.getQueryData<AccessPolicy>(POLICY) ?? (await getAccessPolicy());
        const before = values.map(([unit]) => [unit, valueOf(setting, unit, now) ?? null] as const);
        const next = await patchAccessPolicy(policyPatch(setting, values[0]?.[1], now), ifMatch(now.version));
        client.setQueryData(POLICY, next);
        // Длину и сложность пароля мастер пользователя и окна пароля берут из справочника
        void client.invalidateQueries({ queryKey: referenceQuery.queryKey });
        return before;
      }
      const before: (readonly [Unit, unknown])[] = [];
      let stale = false;
      for (const [unit, wanted] of values) {
        const now = domainNow(unit);
        const was = valueOf(setting, now, undefined);
        before.push([now, was ?? null]);
        const picked = setting.control.type === "events" && done !== undefined;
        const value = picked ? relist(valueOf(setting, unit, undefined), wanted, was) : wanted;
        const patch = unitPatch(setting, now, schemaOf(setting, domain), value);
        const next = await patchUnit(unit.uid, patch, undefined, ifMatch(now.version));
        client.setQueryData(unitKey(unit.uid), next);
        client.setQueryData<Unit[]>(DOMAINS, (list) => list?.map((u) => (u.uid === next.uid ? next : u)));
        stale ||= client.isFetching({ queryKey: DOMAINS, exact: true }) > 0;
      }
      // Чтение, которое шло посреди записи, вернуло бы прежние значения: прочитать ещё раз
      if (stale) void client.invalidateQueries({ queryKey: DOMAINS });
      return before;
    },
    // Здесь, а не у mutate: окно водяного знака закрывается раньше ответа, и его mutate об ответе уже не скажет
    onSuccess: (before, { setting, done }) => {
      if (done === undefined) toast(t("opt.undone"));
      // Секрет прежним не вернуть: сервер его не отдаёт
      else if (setting.control.type === "secret") toast(done);
      else
        toast(done, {
          label: t("common.undo"),
          secs: 8,
          run: () => {
            save.mutate({ setting, values: before.map(([unit, value]) => [domainNow(unit), value] as const) });
          },
        });
    },
    onError: (e, { setting }) => {
      toast(problem(e));
      void client.invalidateQueries({ queryKey: setting.policy ? POLICY : DOMAINS });
    },
  });
  const domainNow = (unit: Unit) => client.getQueryData<Unit[]>(DOMAINS)?.find((u) => u.uid === unit.uid) ?? unit;
  return ({ values, ...rest }: Required<Change>) => {
    // Значения нет — снять его: undefined в запрос не попадает, и сервер не записал бы ничего
    const change = { ...rest, values: values.map(([unit, value]) => [unit, value ?? null] as const) };
    // Второй щелчок приходит раньше, чем переключатель станет занят
    const mine = (m: { state: { variables: unknown } }) =>
      (m.state.variables as Change).setting.id === change.setting.id;
    const busy = client.isMutating({ mutationKey: OPTIONS, predicate: mine }) > 0;
    if (busy && change.setting.control.type === "bool") return;
    save.mutate(change);
  };
}
const DOMAINS = ["units", "domains"];
