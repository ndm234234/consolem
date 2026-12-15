import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { Button } from "../../../ui/Button";
import { ButtonChevron } from "../../../ui/Chevron";
import { Icon } from "../../../ui/Icon";
import { Menu, type MenuEntry } from "../../../ui/Menu";
import { toast } from "../../../ui/toasts";
import { openDialog, usePage } from "../view";
import { createScenario } from "./data";
import { OTHER, useNouns, useProto } from "./names";

/** Создание: правило — своей кнопкой, остальное — в меню второй. */
export function CreateBar() {
  const t = useT();
  const { can } = useSystem();
  const { open } = usePage();
  const { whole, part } = useNouns();
  const label = OTHER[useProto((s) => s.other)](whole);
  const items: MenuEntry[] = [
    { id: "run", gap: true, label: "Что выполняется" },
    {
      id: "scenario",
      label: whole.one,
      onPick: () => open({ type: "scenario", id: createScenario(`${whole.one} без имени`) }),
    },
    {
      id: "part",
      label: part.one,
      onPick: () => {
        open({ type: "library" });
        toast("Прототип: создания нет");
      },
    },
    ...(can("putScenarios")
      ? [{ id: "between", label: t("rules.plan.between"), onPick: () => open({ type: "between" }) }]
      : []),
    { id: "when", gap: true, label: "Когда работает" },
    ...(can("listSchedules")
      ? [{ id: "schedule", label: t("rules.sch"), onPick: () => open({ type: "newSchedule" }) }]
      : []),
    ...(can("putModes") ? [{ id: "mode", label: t("rules.mode"), onPick: () => open({ type: "modes" }) }] : []),
  ];
  return (
    <div className="wk-create" role="toolbar" aria-label="Создать">
      {can("createRule") && (
        <Button small title={t("rules.new")} onClick={() => openDialog({ type: "new" })}>
          <Icon name="plus" />
          {t("rules.add")}
        </Button>
      )}
      <Menu
        align="end"
        button={
          <Button small title="Создать сценарий, задание, расписание или режим">
            <Icon name="plus" />
            {label}
            <ButtonChevron />
          </Button>
        }
        items={items}
      />
    </div>
  );
}
