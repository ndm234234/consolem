import { useRef, type ReactNode } from "react";
import { useT } from "../../../core/i18n/I18n";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { Icon } from "../../../ui/Icon";

interface Props {
  title: string;
  /** Кнопка, которая ставит правку в правило: «Изменить событие» */
  save: string;
  onSave: () => void;
  /** «Убрать событие»; нет её — узел из правила не убирают */
  remove?: string | undefined;
  onRemove?: (() => void) | undefined;
  /** Что ещё не так с узлом */
  problem?: string | undefined;
  /** Вид узла меняют в этом же окне: steady — высота от него не зависит, low — не меньше обычной для события */
  size?: "steady" | "low" | undefined;
  onClose: () => void;
  children: ReactNode;
}
/** Окно узла схемы. Правка попадает в правило по кнопке, «Отмена» её бросает. */
export function NodeDialog(props: Props) {
  const { title, save, onSave, remove, onRemove, problem, size, onClose, children } = props;
  const t = useT();
  // Фокус переходит к узлу на схеме, а не туда, откуда окно открыли
  const done = useRef(false);
  const submit = () => {
    done.current = true;
    onSave();
    onClose();
  };
  return (
    <Dialog
      title={title}
      className={["st-dlg", size].filter(Boolean).join(" ")}
      wide
      firm
      onClose={onClose}
      onEnter={submit}
      back={() => !done.current}
      foot={
        <>
          {remove !== undefined && (
            <Button
              onClick={() => {
                onClose();
                onRemove?.();
              }}
            >
              {remove}
            </Button>
          )}
          <span className="tfoot-gap" />
          <Button onClick={onClose}>{t("common.cancel")}</Button>
          <Button primary onClick={submit}>
            {save}
          </Button>
        </>
      }
    >
      {children}
      <p className="st-dlg-why" role="status">
        {problem !== undefined && problem !== "" && (
          <span className="st-err">
            <Icon name="triangle-alert" /> {problem}
          </span>
        )}
      </p>
    </Dialog>
  );
}
