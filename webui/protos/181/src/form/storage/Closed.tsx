import type { ReactNode } from "react";
import { useT } from "../../core/i18n/I18n";
import { Icon } from "../../ui/Icon";
import "./storage181.css";

/** Поля временного архива резервного сервера закрыты: человек его не меняет. Сами поля не нажать и не выбрать с клавиатуры. */
export function Closed({ on, children }: { on: boolean; children: ReactNode }) {
  return on ? (
    <div className="fx-closed" inert>
      {children}
    </div>
  ) : (
    children
  );
}

/** Почему поля закрыты. */
export function FailoverNote() {
  const t = useT();
  return (
    <div className="nt fx-note">
      <b>
        <Icon name="lock" /> {t("arc.failover")}
      </b>
      <div>{t("arc.failover.note")}</div>
    </div>
  );
}
