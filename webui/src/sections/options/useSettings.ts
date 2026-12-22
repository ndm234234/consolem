import { useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getAccessPolicy, patchAccessPolicy, patchUnit } from "../../core/api/gen/contract";
import type { AccessPolicy, Unit } from "../../core/api/gen/contract.schemas";
import { ifMatch } from "../../core/api/request";
import { useDomainChoice, useDomains } from "../../core/domain/domain";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { unitKey } from "../../core/units/queries";
import { asFields } from "../../form/schema";
import { toast } from "../../ui/toasts";
import type { Setting } from "./settings";
export { isOffline } from "./values";
import { policyPatch, schemaOf, unitPatch, valueOf } from "./values";

const POLICY = ["access", "policy"];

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
  /** Кому что записать; у политики — одна запись */
  values: readonly (readonly [Unit, unknown])[];
  /** «Длина пароля: 8 — «Домен 1»»; нет — это отмена */
  done?: string;
}
interface Saved extends Change {
  /** Прежние значения — для «Отменить» */
  before?: Change["values"];
}

export const useSaving = (id: string) => useIsMutating({ mutationKey: ["options", id] }) > 0;

/** Запись сразу, с «Отменить». id — чья: об этом спросит useSaving. Правки идут по очереди: следующая — с версией, которую вернула прежняя. */
export function useSave(id?: string) {
  const t = useT();
  const problem = useProblemText();
  const client = useQueryClient();
  const domain = useDomainSchema();
  const save = useMutation({
    scope: { id: "options" },
    mutationKey: ["options", id],
    mutationFn: async ({ setting, values }: Saved) => {
      if (setting.policy) {
        const now = client.getQueryData<AccessPolicy>(POLICY) ?? (await getAccessPolicy());
        const next = await patchAccessPolicy(policyPatch(setting, values[0]?.[1], now), ifMatch(now.version));
        client.setQueryData(POLICY, next);
        return;
      }
      for (const [unit, value] of values) {
        const now = domainsNow().find((u) => u.uid === unit.uid) ?? unit;
        const patch = unitPatch(setting, now, schemaOf(setting, domain), value);
        const next = await patchUnit(unit.uid, patch, undefined, ifMatch(now.version));
        client.setQueryData(unitKey(unit.uid), next);
        client.setQueryData<Unit[]>(DOMAINS, (list) => list?.map((u) => (u.uid === next.uid ? next : u)));
      }
    },
    // Здесь, а не у mutate: окно водяного знака закрывается раньше ответа, и его mutate об ответе уже не скажет
    onSuccess: (_, { setting, done, before }) => {
      if (done === undefined) toast(t("opt.undone"));
      // Секрет прежним не вернуть: сервер его не отдаёт
      else if (!before || setting.control.type === "secret") toast(done);
      else
        toast(done, {
          label: t("common.undo"),
          secs: 8,
          run: () => {
            save.mutate({ setting, values: before });
          },
        });
    },
    onError: (e, { setting }) => {
      toast(problem(e));
      void client.invalidateQueries({ queryKey: setting.policy ? POLICY : DOMAINS });
    },
  });
  const domainsNow = () => client.getQueryData<Unit[]>(DOMAINS) ?? [];
  return (change: Required<Change>) => {
    // Второй щелчок приходит раньше, чем переключатель станет занят
    const busy = client.isMutating({ mutationKey: ["options", id] }) > 0;
    if (busy && change.setting.control.type === "bool") return;
    const policy = client.getQueryData<AccessPolicy>(POLICY);
    const before = change.values.map(([unit]) => [unit, valueOf(change.setting, unit, policy) ?? null] as const);
    save.mutate({ ...change, before });
  };
}
const DOMAINS = ["units", "domains"];
