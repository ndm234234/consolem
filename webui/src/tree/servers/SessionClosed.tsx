import { useEffect, useEffectEvent } from "react";
import { useT } from "../../core/i18n/I18n";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { useSessionClosed } from "./session";

/** Консоль вошла через исключённый сервер. leave — уйти к входу; входа нет (показ, стенд) — окно с причиной. */
export function SessionClosed({ leave }: { leave?: (() => void) | undefined }) {
  const t = useT();
  const server = useSessionClosed();
  const onClosed = useEffectEvent(() => leave?.());
  useEffect(() => {
    if (server !== null) onClosed();
  }, [server]);
  if (server === null || leave) return null;
  const again = () => location.reload();
  return (
    <Dialog
      title={t("session.closed")}
      onClose={again}
      foot={
        <Button primary onClick={again}>
          {t("session.again")}
        </Button>
      }
    >
      <p>{t("session.why", { name: server })}</p>
      <p>{t("session.how")}</p>
    </Dialog>
  );
}
