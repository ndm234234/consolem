import type { SectionScreen } from "../../core/kinds/section";
import { lazyPart } from "../../ui/lazyPart";
import { pageLabel, pagesOf } from "./pages";
import { TEMPLATE_FINDS } from "./template/finds";
import { SETTINGS } from "./settings";

export const optionsSection: SectionScreen = {
  Aside: lazyPart(async () => (await import("./Options")).OptionsList),
  Main: lazyPart(async () => (await import("./Options")).Options),
  filters: true,
  Background: lazyPart(async () => (await import("./licenses/WizardHost")).WizardHost),
  finds: (system, t) => {
    const pages = pagesOf(system);
    return [
      ...pages.map(({ id }) => ({
        mark: t("search.mark.page"),
        title: t(pageLabel(id)),
        sub: t("search.pageSub"),
        place: { app: "sys", option: id },
        inAside: true,
      })),
      ...SETTINGS.filter((s) => pages.some((p) => p.id === s.page)).map((s) => ({
        mark: t("search.mark.setting"),
        title: t(s.label),
        sub: t(pageLabel(s.page)),
        place: { app: "sys", option: s.id },
      })),
      ...(pages.some((p) => p.id === "export") ? TEMPLATE_FINDS : []).map((label) => ({
        mark: t("search.mark.setting"),
        title: t(label),
        sub: t(pageLabel("export")),
        place: { app: "sys", option: "export" },
      })),
    ];
  },
};
