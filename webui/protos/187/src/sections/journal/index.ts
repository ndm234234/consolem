import type { SectionScreen } from "../../core/kinds/section";
import { lazyPart } from "../../ui/lazyPart";
import type { Level } from "./conditions";
import { journal, refine } from "./state";

const CATEGORIES = [null, "audit", "alarm", "info"] as const;
const LEVELS_OF: Record<"audit" | "alarm" | "info", Level[]> = {
  audit: ["audit"],
  alarm: ["alarm", "error"],
  info: ["info"],
};

export const journalSection: SectionScreen = {
  Aside: lazyPart(async () => (await import("./Filters")).Filters),
  Main: lazyPart(async () => (await import("./Journal")).Journal),
  Search: lazyPart(async () => (await import("./SearchField")).SearchField),
  finds: ({ can }, t) => {
    const found = { mark: t("search.mark.log"), sub: t("search.logSub"), place: { app: "log" } };
    return [
      ...CATEGORIES.map((id) => ({
        ...found,
        title: t(`log.category.${id ?? "all"}`),
        onGo: () => {
          refine((c) => ({ ...c, levels: id ? LEVELS_OF[id] : [] }), { category: id });
        },
      })),
      ...(can("listOperations")
        ? [
            {
              ...found,
              title: t("log.ops"),
              onGo: () => {
                journal.setState({ view: "ops" });
              },
            },
          ]
        : []),
    ];
  },
};
