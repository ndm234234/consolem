import type { ReactNode } from "react";
import { useT } from "../../core/i18n/I18n";
import { Icon } from "../../ui/Icon";
import "./storage181.css";

/** Поля временного архива резервного сервера закрыты: человек его не меняет. Поля закрывает fieldset: значения видны и читаются программой экрана. */
export function Closed({ on, children }: { on: boolean; children: ReactNode }) {
  return on ? (
    <fieldset className="fx-closed" disabled>
      {children}
    </fieldset>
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
