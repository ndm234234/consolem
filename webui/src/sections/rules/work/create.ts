import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { hasAbility } from "../../../core/kinds/abilities";
import type { System } from "../../../core/kinds/system";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { pageOption, type NewStart, type Page } from "../../../core/nav/rulesPage";
import { menuGroups, menuItem } from "../../../tree/menuItems";
import type { MenuEntry } from "../../../ui/Menu";
import { taskKinds } from "../catalog";
import { editNewRule, openDialog, usePage, view } from "../view";
import { askPage } from "./asked";
import { useTaskUses } from "./objects";

/** Виды заданий, которые консоль может завести: сами по себе, без родителя. */
export function creatable(system: Pick<System, "kinds" | "can">) {
  const { kinds, can } = system;
  if (!can("createUnits")) return [];
  return taskKinds(kinds).flatMap((id) => {
    const kind = kinds.get(id);
    return kind && hasAbility(system, id, "create") && kind.createParents?.includes(null) ? [kind] : [];
  });
}

type Kind = "rule" | `rule.${NewStart}` | "task" | "between" | "schedule" | "dayGroup" | "mode";
interface Create {
  /** Имя объекта: в меню «Задание и другое» */
  label: string;
  /** Действие: в меню правой кнопки */
  action: string;
  can: boolean;
  run: () => void;
}

/** Окно «Новое правило» со способом запуска, который назвал пункт меню. */
function newRule(start: NewStart) {
  const { newRule: was } = view.getState();
  if (was.start !== start || was.step !== "template") editNewRule({ start, step: "template", template: "", q: "" });
  openDialog({ type: "new" });
}

/** Всё, что создают в разделе. null — заданий система не создаёт: меню остаются прежними. */
export function useCreate(): Record<Kind, Create> | null {
  const t = useT();
  const system = useSystem();
  const { can } = system;
  const { open } = usePage();
  if (!creatable(system).length) return null;
  const rule = (action: string, run: () => void) => ({ label: t("rules.add"), action, can: can("createRule"), run });
  return {
    rule: rule(t("rules.new"), () => openDialog({ type: "new" })),
    "rule.event": rule(t("work.new.event"), () => newRule("event")),
    "rule.schedule": rule(t("work.new.schedule"), () => newRule("schedule")),
    "rule.manual": rule(t("work.new.manual"), () => newRule("manual")),
    task: {
      label: t("work.task"),
      action: t("work.new.task"),
      can: true,
      run: () => {
        const { draft } = view.getState();
        // Черновик у консоли один: чужой страница задания сбросила бы, а окно его не трогает
        if (draft && draft.task === undefined) openDialog({ type: "newTask" });
        else open({ type: "newTask", from: "" });
      },
    },
    between: {
      label: t("rules.plan.between"),
      action: t("work.new.between"),
      can: can("putScenarios"),
      run: () => askPage("between"),
    },
    schedule: {
      label: t("rules.sch"),
      action: t("rules.sch.newName"),
      can: can("createSchedule"),
      run: () => open({ type: "newSchedule" }),
    },
    dayGroup: {
      label: t("rules.days.group"),
      action: t("rules.days.new"),
      can: can("createDayGroup"),
      run: () => askPage("days"),
    },
    mode: {
      label: t("rules.mode"),
      action: t("rules.mode.new"),
      can: can("putModes"),
      run: () => askPage("modes"),
    },
  };
}

const OF_PAGE: Partial<Record<Page["type"], Kind>> = {
  modes: "mode",
  days: "dayGroup",
  between: "between",
  schedule: "schedule",
  newSchedule: "schedule",
  tasks: "task",
  task: "task",
};
/** Меню правой кнопки строки: создать такой же объект. own — меню самого объекта, у него ещё «Открыть». */
export function useRowMenu(page: Page, own?: readonly MenuEntry[]): MenuEntry[] {
  const t = useT();
  const at = usePage();
  const create = useCreate();
  if (!create) return [];
  const kind = OF_PAGE[page.type];
  const one = kind && create[kind];
  const here = pageOption(at.page) === pageOption(page);
  return menuGroups(
    own && !here ? [menuItem("open", t("rules.open"), () => at.open(page), { main: true })] : [],
    [...(own ?? [])],
    [
      ...(one?.can ? [menuItem("new", one.action, one.run, { icon: "plus" })] : []),
      ...(page.type === "overview"
        ? [menuItem("check", t("rules.checkAll", { n: 0 }), () => openDialog({ type: "check" }))]
        : []),
    ],
  );
}

const PLACE = ["rule", "task", "between", "schedule", "mode"] as const;
/** Меню пустого места списка: всё, что здесь создают. */
export function usePlaceMenu(): MenuEntry[] {
  const t = useT();
  const { can } = useSystem();
  const create = useCreate();
  const check = menuItem("check", t("rules.checkAll", { n: 0 }), () => openDialog({ type: "check" }));
  if (!create)
    return [
      ...(can("createRule")
        ? [menuItem("new", t("rules.new"), () => openDialog({ type: "new" }), { icon: "plus" as const })]
        : []),
      check,
    ];
  return menuGroups(
    PLACE.filter((k) => create[k].can).map((k) => menuItem(k, create[k].action, create[k].run, { icon: "plus" })),
    [check],
  );
}

const NAMED = 3;
/** Меню задания: у кнопки «Ещё» и у строки. */
export function useTaskMenu(): (unit: Unit) => MenuEntry[] {
  const t = useT();
  const system = useSystem();
  const { open } = usePage();
  const usesOf = useTaskUses();
  return (unit) => {
    const uses = usesOf(unit.uid).map((x) => x.name);
    const more = uses.length > NAMED ? `, ${t("rules.andMore", { n: uses.length - NAMED })}` : "";
    const list = uses.slice(0, NAMED).join(", ") + more;
    return menuGroups(
      creatable(system).length
        ? [menuItem("copy", t("rules.duplicate"), () => open({ type: "newTask", from: unit.uid }))]
        : [],
      system.can("deleteObjects") && hasAbility(system, unit.kind, "delete")
        ? [
            menuItem("delete", t("rules.delete"), () => openDialog({ type: "deleteTask", uid: unit.uid }), {
              danger: true,
              why: uses.length ? t("work.usedWhy", { list }) : undefined,
            }),
          ]
        : [],
    );
  };
}
