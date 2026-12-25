import { shown } from "../../core/draft/draft";
import type { ProfileCard } from "../../core/kinds/card";
import { lazyPart } from "../../ui/lazyPart";
import { hasProfile } from "../../core/kinds/system";
import { kindsOfView, NO_KINDS } from "../../core/units/lists";
import { domainNameError, domainsQuery } from "../../form/domainName";
import { LIST_KINDS } from "./faceLists";

export const domainCard: ProfileCard = {
  for: "core.domain/1",
  tabs: (_, system) => {
    const servers = hasProfile(system.kinds, "vms.server/1") || system.kinds.has("platform.server");
    const list = [
      { id: "flds", label: "domain.tab.folders", on: system.layouts.some((l) => l.id === "folders") },
      { id: "gen", label: "domain.tab.gen", on: true },
      { id: "cams", label: "domain.tab.devices", on: kindsOfView(system, "cam") !== NO_KINDS },
      { id: "srvs", label: "domain.tab.servers", on: servers },
      {
        id: "lists",
        label: "domain.tab.lists",
        on: system.can("listUnitEntries") && LIST_KINDS.some((k) => system.kinds.has(k)),
      },
      { id: "lic", label: "domain.tab.licenses", on: system.can("listLicenseKeys") },
      { id: "topo", label: "domain.tab.topology", on: servers },
    ] as const;
    return list.filter((x) => x.on);
  },
  Card: lazyPart(async () => (await import("./DomainCard")).DomainCard),
  // Пустое или занятое имя закрывает план, как в старой: сервер имя домена не проверяет
  planBlock: async (draft, _, client) => {
    const name = shown(draft.base, draft, ["name"]);
    if (typeof name !== "string" || name === draft.base.name) return null;
    const others = name.trim() ? await client.query(domainsQuery) : [];
    return domainNameError(name, true, draft.base.uid, others);
  },
};
