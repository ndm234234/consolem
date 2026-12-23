import { useT } from "../../../core/i18n/I18n";
import { Button } from "../../../ui/Button";
import { ButtonChevron } from "../../../ui/Chevron";
import { Icon } from "../../../ui/Icon";
import { Menu, type MenuEntry } from "../../../ui/Menu";
import type { useCreate } from "./create";
import "./flow.css";

type Creates = NonNullable<ReturnType<typeof useCreate>>;

/** Создание: правило — своей кнопкой, остальное — в меню второй. */
export function CreateBar({ create }: { create: Creates }) {
  const t = useT();
  const part = (id: string, label: string, keys: readonly (keyof Creates)[]): MenuEntry[] => {
    const items = keys
      .filter((k) => create[k].can)
      .map((k) => ({ id: k, label: create[k].label, onPick: create[k].run }));
    return items.length ? [{ id, gap: true, label }, ...items] : [];
  };
  return (
    <div className="wk-create" role="toolbar" aria-label={t("work.create")}>
      {create.rule.can && (
        <Button small title={create.rule.action} onClick={create.rule.run}>
          <Icon name="plus" />
          {create.rule.label}
        </Button>
      )}
      <Menu
        align="end"
        button={
          <Button small title={t("work.create.hint")}>
            <Icon name="plus" />
            {t(
              create.scenario.can
                ? "work.create.more"
                : create.task.can
                  ? "work.create.moreTask"
                  : "script.create.more",
            )}
            <ButtonChevron />
          </Button>
        }
        items={[
          ...part("runs", t("work.create.runs"), ["scenario", "task", "pack", "script", "between"]),
          ...part("when", t("work.create.when"), ["schedule", "mode"]),
        ]}
      />
    </div>
  );
}
