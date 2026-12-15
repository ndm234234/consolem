import { Button } from "../../../ui/Button";
import { ButtonChevron } from "../../../ui/Chevron";
import { Icon } from "../../../ui/Icon";
import { Menu, type MenuEntry } from "../../../ui/Menu";
import { useCreate } from "./create";
import { useNouns } from "./names";

/** Создание: правило — своей кнопкой, остальное — в меню второй. */
export function CreateBar() {
  const { whole } = useNouns();
  const create = useCreate();
  const pick = (kinds: readonly (keyof typeof create)[]): MenuEntry[] =>
    kinds.filter((k) => create[k].can).map((k) => ({ id: k, label: create[k].label, onPick: create[k].run }));
  const items: MenuEntry[] = [
    { id: "run", gap: true, label: "Что выполняется" },
    ...pick(["scenario", "part", "between"]),
    { id: "when", gap: true, label: "Когда работает" },
    ...pick(["schedule", "mode"]),
  ];
  return (
    <div className="wk-create" role="toolbar" aria-label="Создать">
      {create.rule.can && (
        <Button small title={create.rule.action} onClick={create.rule.run}>
          <Icon name="plus" />
          {create.rule.label}
        </Button>
      )}
      <Menu
        align="end"
        button={
          <Button small title="Создать сценарий, задание, расписание или режим">
            <Icon name="plus" />
            {`${whole.one} и другое`}
            <ButtonChevron />
          </Button>
        }
        items={items}
      />
    </div>
  );
}
