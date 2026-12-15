import { useEffect, useEffectEvent } from "react";
import type { RuleContent } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { nav } from "../../../core/nav/nav";
import { pageOption, type Page } from "../../../core/nav/rulesPage";
import { menuItem } from "../../../tree/menuItems";
import type { MenuEntry } from "../../../ui/Menu";
import { editNewRule, openDialog, usePage, view } from "../view";
import { useLists } from "../queries";
import { ask, copyPart, copyScenario, createPart, createScenario, rulesOf, rulesWith, usedBy, useWork } from "./data";
import { newOf, useNouns } from "./names";

type Start = RuleContent["start"];
type Kind = "rule" | `rule.${Start}` | "scenario" | "part" | "between" | "schedule" | "dayGroup" | "mode";
interface Create {
  /** Имя объекта: в меню «Сценарий и другое» */
  label: string;
  /** Действие: в меню правой кнопки */
  action: string;
  can: boolean;
  run: () => void;
}

/** Вкладка-просьба: страница открыта, чтобы сразу создать. Переход отменили — создания нет. */
const ASKED = "new";
/** Страница создаёт, если её открыли с просьбой. */
export function useAsked(page: Page, run: () => void) {
  const { tab, openTab } = usePage();
  const start = useEffectEvent(() => {
    // Эффект в разработке идёт дважды: вторую просьбу не принимать
    if (nav.getState().place.tab !== ASKED) return;
    openTab(page, "cfg");
    run();
  });
  useEffect(() => {
    if (tab === ASKED) start();
  }, [tab]);
}

/** Окно «Новое правило» со способом запуска, который назвал пункт меню. */
function newRule(start: Start) {
  if (view.getState().newRule.start !== start || view.getState().newRule.step !== "template")
    editNewRule({ start, step: "template", template: "", q: "" });
  openDialog({ type: "new" });
}

/** Всё, что создают в разделе. */
export function useCreate(): Record<Kind, Create> {
  const t = useT();
  const { can } = useSystem();
  const { open } = usePage();
  const { whole, part } = useNouns();
  const rule = (action: string, run: () => void) => ({ label: t("rules.add"), action, can: can("createRule"), run });
  return {
    rule: rule(t("rules.new"), () => openDialog({ type: "new" })),
    "rule.event": rule("Новое правило по событию", () => newRule("event")),
    "rule.schedule": rule("Новое правило по расписанию", () => newRule("schedule")),
    "rule.manual": rule("Новое правило с ручным запуском", () => newRule("manual")),
    schedule: {
      label: t("rules.sch"),
      action: t("rules.sch.newName"),
      can: can("createSchedule"),
      run: () => open({ type: "newSchedule" }),
    },
    scenario: {
      label: whole.one,
      action: newOf(whole.one),
      can: true,
      run: () => open({ type: "scenario", id: createScenario(`${whole.one} без имени`) }),
    },
    part: {
      label: part.one,
      action: newOf(part.one),
      can: true,
      run: () => open({ type: "part", id: createPart(`${part.one} без имени`) }),
    },
    between: {
      label: t("rules.plan.between"),
      action: "Новое правило между камерами",
      can: can("putScenarios"),
      run: () => open({ type: "between" }, ASKED),
    },
    dayGroup: {
      label: t("rules.days.group"),
      action: t("rules.days.new"),
      can: can("createDayGroup"),
      run: () => open({ type: "days" }, ASKED),
    },
    mode: {
      label: t("rules.mode"),
      action: t("rules.mode.new"),
      can: can("putModes"),
      run: () => open({ type: "modes" }, ASKED),
    },
  };
}

/** Меню готового сценария или задания: у кнопки «Ещё» и у строки. */
export function useObjectMenu(page: Page): MenuEntry[] {
  const t = useT();
  const { open } = usePage();
  const { rules } = useLists();
  const { ready } = useWork();
  if (page.type !== "scenario" && page.type !== "part") return [];
  const isScenario = page.type === "scenario";
  const scenario = isScenario ? ready.scenarios.find((s) => s.id === page.id) : undefined;
  const part = isScenario ? undefined : ready.parts.find((p) => p.id === page.id);
  if (!scenario && !part) return [];
  const users = isScenario
    ? rulesOf(page.id, rules)
    : [...usedBy(page.id, ready.scenarios), ...rulesWith(page.id, rules)];
  const copy = () => {
    if (scenario) open({ type: "scenario", id: copyScenario(scenario) });
    else if (part) open({ type: "part", id: copyPart(part) });
  };
  return [
    ...(scenario?.enabled ? [menuItem("run", "Запустить…", () => ask({ what: "run", id: page.id }))] : []),
    menuItem("copy", t("rules.duplicate"), copy),
    { id: "gap-drop", gap: true },
    menuItem("drop", t("rules.delete"), () => ask({ what: isScenario ? "dropScenario" : "dropPart", id: page.id }), {
      danger: true,
      why: users.length ? `Сначала убрать отсюда: ${users.map((u) => u.name).join(", ")}` : undefined,
    }),
  ];
}

const OF_PAGE: Partial<Record<Page["type"], Kind>> = {
  modes: "mode",
  days: "dayGroup",
  between: "between",
  schedule: "schedule",
  newSchedule: "schedule",
  scenario: "scenario",
  part: "part",
  library: "part",
};
/** Меню правой кнопки строки: создать такой же объект. У самого объекта ещё «Открыть». */
export function useRowMenu(page: Page, object: boolean): MenuEntry[] {
  const t = useT();
  const at = usePage();
  const create = useCreate();
  const kind = OF_PAGE[page.type];
  const one = kind && create[kind];
  const own = useObjectMenu(page);
  return [
    ...(object && pageOption(at.page) !== pageOption(page)
      ? [menuItem("open", t("rules.open"), () => at.open(page), { main: true })]
      : []),
    ...(own.length ? [...own, { id: "gap-own", gap: true as const }] : []),
    ...(one?.can ? [menuItem("new", one.action, one.run, { icon: "plus" })] : []),
    ...(page.type === "overview"
      ? [menuItem("check", t("rules.checkAll", { n: 0 }), () => openDialog({ type: "check" }))]
      : []),
  ];
}
/** Меню пустого места списка: всё, что здесь создают. */
export function usePlaceMenu(): MenuEntry[] {
  const t = useT();
  const create = useCreate();
  const kinds = ["rule", "scenario", "part", "between", "schedule", "mode"] as const;
  return [
    ...kinds.filter((k) => create[k].can).map((k) => menuItem(k, create[k].action, create[k].run, { icon: "plus" })),
    { id: "gap", gap: true },
    menuItem("check", t("rules.checkAll", { n: 0 }), () => openDialog({ type: "check" })),
  ];
}
