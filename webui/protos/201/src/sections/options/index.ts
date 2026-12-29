import type { SectionScreen } from "../../core/kinds/section";
import { lazyPart } from "../../ui/lazyPart";
import { hasServerZone, pageName, pagesOf } from "./pages";
import { optionsPlan } from "./plan";
export { OptionPlanNote } from "./OptionPlanNote";
export { optionPlanLines } from "./planLines";
export { categoryWords } from "./bookmarks/planLines";
import { hasProviders, MAPS_FINDS } from "./maps/finds";
import { TEMPLATE_FINDS } from "./template/finds";
import { SETTINGS } from "./settings";

export const optionsSection: SectionScreen = {
  Aside: lazyPart(async () => (await import("./Options")).OptionsList),
  Main: lazyPart(async () => (await import("./Options")).Options),
  plan: optionsPlan,
  filters: true,
  Background: lazyPart(async () => (await import("./licenses/WizardHost")).WizardHost),
  finds: (system, t) => {
    const pages = pagesOf(system);
    // Поставщиков несколько — прежних опций «Подложка» и «Масштаб и центр» на странице нет
    const providers = hasProviders(system.kinds);
    return [
      ...pages.map(({ id }) => ({
        mark: t("search.mark.page"),
        title: pageName(id, t, system.kinds),
        sub: t("search.pageSub"),
        place: { app: "sys", option: id },
        inAside: true,
      })),
      ...SETTINGS.filter((s) => pages.some((p) => p.id === s.page) && !(providers && s.page === "maps")).map((s) => ({
        mark: t("search.mark.setting"),
        title: t(s.label),
        sub: pageName(s.page, t, system.kinds),
        place: { app: "sys", option: s.id },
      })),
      // Пояс меняют в карточке сервера, страница «Время» ведёт туда
      ...(pages.some((p) => p.id === "ntp") && hasServerZone(system.kinds)
        ? [
            {
              mark: t("search.mark.setting"),
              title: t("opt.words.ntp"),
              sub: pageName("ntp", t, system.kinds),
              place: { app: "sys", option: "ntp" },
            },
          ]
        : []),
      ...(pages.some((p) => p.id === "export") ? TEMPLATE_FINDS : []).map((label) => ({
        mark: t("search.mark.setting"),
        title: t(label),
        sub: pageName("export", t, system.kinds),
        place: { app: "sys", option: "export" },
      })),
      ...(providers && pages.some((p) => p.id === "maps") ? MAPS_FINDS : []).map(({ id, label }) => ({
        mark: t("search.mark.setting"),
        title: t(label),
        sub: pageName("maps", t, system.kinds),
        place: { app: "sys", option: id },
      })),
    ];
  },
};
