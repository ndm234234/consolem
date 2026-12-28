import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Confirm } from "../../ui/Confirm";
import { scheduleDelete } from "../../core/deletion/deletion";
import { useState } from "react";
import { Button } from "../../ui/Button";
import { ButtonChevron } from "../../ui/Chevron";
import { Menu } from "../../ui/Menu";
import { MenuLabel } from "./RuleRow";

/** Номера у нового правила ещё нет */
const NEW = "rule:new";

interface Props {
  name: string;
  operatorMenu: boolean;
  /** В правиле ошибка */
  /** Текст под кнопками: что сделать, чтобы запустить */
  noteId: string;
  /** Ошибка самого правила: с ней не идёт и пробный запуск */
  untestable: boolean;
  onTest: () => void;
  onDelete: () => void;
}
/** Кнопки нового правила: те же, что у сохранённого. Запускать, приглушать и копировать ещё нечего. */
export function NewActions({ name, operatorMenu, noteId, untestable, onTest, onDelete }: Props) {
  const t = useT();
  const { can, ruleField } = useSystem();
  const [asking, setAsking] = useState(false);
  const item = (id: string, label: string, onPick?: () => void) => ({
    id,
    label: <MenuLabel>{label}</MenuLabel>,
    disabled: !onPick,
    onPick: onPick ?? (() => undefined),
  });
  return (
    <>
      {can("testRule") && (
        <Button
          small
          title={t(untestable ? "rules.why.test" : "rules.test.hint")}
          disabled={untestable}
          onClick={onTest}
        >
          {t("rules.test")}
        </Button>
      )}
      {can("runRule") && (
        <Button small disabled aria-describedby={noteId}>
          {t("rules.run")}
        </Button>
      )}
      <Menu
        align="end"
        items={[
          ...(ruleField("mute") ? [item("mute", t("rules.mute"))] : []),
          item("copy", t("rules.duplicate")),
          { id: "gap", gap: true as const },
          item("delete", t("rules.delete"), () => setAsking(true)),
        ]}
        button={
          <button type="button" className="btn s">
            {t("common.more")}
            <ButtonChevron />
          </button>
        }
      />
      {asking && (
        <Confirm
          title={t("rules.deleteTitle", { n: 1 })}
          action={t("rules.deleteDo")}
          count={1}
          onConfirm={() => scheduleDelete([NEW], `«${name}»`, onDelete)}
          onClose={() => setAsking(false)}
        >
          <p>{t("rules.deleteLoss")}</p>
          <ul className="bk-del">
            <li>{`«${name}»`}</li>
            {operatorMenu && <li>{t("rules.deleteButtons", { n: 1 })}</li>}
          </ul>
          <p>{t("rules.deleteStays")}</p>
        </Confirm>
      )}
    </>
  );
}
