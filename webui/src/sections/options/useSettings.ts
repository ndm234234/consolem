import { useQuery } from "@tanstack/react-query";
import { getAccessPolicy } from "../../core/api/gen/contract";
import type { AccessPolicy, Unit } from "../../core/api/gen/contract.schemas";
import { useDomainChoice, useDomains } from "../../core/domain/domain";
import { useDrafts } from "../../core/draft/drafts";
import { useSystem } from "../../core/kinds/SystemProvider";
import { asFields } from "../../form/schema";
import { POLICY_KEY, POLICY_OWNER, withDraft, withSteps } from "./optionsDraft";
export { isOffline } from "./values";

/** Политика входа на сервере. */
export function usePolicy(): AccessPolicy | undefined {
  const { can } = useSystem();
  return useQuery({ queryKey: POLICY_KEY, enabled: can("getAccessPolicy"), queryFn: () => getAccessPolicy() }).data;
}
/** Политика входа с правками, которые ждут «Применить». */
export function useDraftedPolicy(): AccessPolicy | undefined {
  const steps = useDrafts((s) => s.steps[POLICY_OWNER]);
  return withSteps(usePolicy(), steps);
}

/** Домены, выбранные в рельсе. */
export function useShownDomains(): readonly Unit[] {
  const choice = useDomainChoice();
  return (useDomains().data ?? []).filter((d) => choice === null || d.uid === choice);
}
/** Домен с правками, которые ждут «Применить». */
export function useDrafted(): (domain: Unit) => Unit {
  const all = useDrafts((s) => s.drafts);
  return (domain) => withDraft(domain, all[domain.uid]);
}

export function useDomainSchema() {
  const { kinds } = useSystem();
  const domains = useDomains().data ?? [];
  return asFields(kinds.get(domains[0]?.kind ?? "domain")?.schema);
}
