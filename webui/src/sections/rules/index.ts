import type { SectionScreen } from "../../core/kinds/section";
import { pagePlace } from "../../core/nav/rulesPage";
import { rulesQuery, shownRules } from "../../core/rules";
import { lazyPart } from "../../ui/lazyPart";
import { lastPlace } from "./view";

export const rulesSection: SectionScreen = {
  Aside: lazyPart(async () => (await import("./RulesAside")).RulesAside),
  Main: lazyPart(async () => (await import("./RulesMain")).RulesMain),
  filters: true,
  Background: lazyPart(async () => (await import("./DraftKeeper")).RulesBackground),
  home: lastPlace,
  finds: (_, t, client) =>
    shownRules(client.getQueryData(rulesQuery.queryKey) ?? []).map(({ id, name, enabled, logOnly }) => ({
      mark: t("search.mark.rule"),
      title: name,
      sub: t(!enabled ? "search.rule.off" : logOnly ? "search.rule.watch" : "search.rule.work"),
      place: pagePlace({ type: "rule", id }),
    })),
};
