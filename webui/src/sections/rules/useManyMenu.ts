import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import type { MenuEntry } from "../../ui/Menu";
import { clearMarks, openDialog, useView } from "./view";

/** Меню отмеченного правила, когда отмечено несколько: действия над всеми. */
export function useManyMenu(id: string): MenuEntry[] | null {
  const t = useT();
  const { can, ruleField } = useSystem();
  const marked = useView((s) => s.marked);
  if (marked.size < 2 || !marked.has(id)) return null;
  const ids = [...marked];
  const item = (key: string, label: string, onPick: () => void, danger = false) => ({
    id: key,
    label: t("rules.ofMany", { label, n: ids.length }),
    danger,
    onPick,
  });
  return [
    ...(can("updateRules")
      ? [
          item("work", t("rules.turnOn"), () => openDialog({ type: "state", ids, mode: "work" })),
          ...(ruleField("logOnly")
            ? [item("watch", t("rules.mode.watch"), () => openDialog({ type: "state", ids, mode: "watch" }))]
            : []),
          item("off", t("rules.turnOff"), () => openDialog({ type: "state", ids, mode: "off" })),
          ...(ruleField("mute")
            ? [
                { id: "gap1", gap: true as const },
                item("mute", t("rules.mute"), () => openDialog({ type: "mute", ids })),
              ]
            : []),
        ]
      : []),
    { id: "unmark", label: t("rules.unmark"), onPick: clearMarks },
    ...(can("deleteObjects")
      ? [
          { id: "gap2", gap: true as const },
          item("delete", t("rules.delete"), () => openDialog({ type: "delete", ids }), true),
        ]
      : []),
  ];
}
