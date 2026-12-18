import "./twoFactor.css";
import { useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { toast } from "../../ui/toasts";
import type { Target } from "./EnableWindow";
import { isLost, useTwoFactorCommands } from "./useCommands";

/** «Сбросить ключ 2FA?»: требование остаётся, новый ключ пользователь получит при следующем входе. */
export function ResetWindow({ user, onClose }: { user: Target; onClose: () => void }) {
  const t = useT();
  const problemText = useProblemText();
  const { disable } = useTwoFactorCommands();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const send = async () => {
    if (busy) return;
    setBusy(true);
    setNote(null);
    try {
      const result = (await disable([{ userId: user.id }])).get(user.id);
      if (result === "ok" || result === "notEnabled") {
        onClose();
        toast(t("tfaRule.reset.done", { login: user.login }));
      } else setNote(t(result === "userNotFound" ? "twoFactor.one.missing" : "twoFactor.off.failed"));
    } catch (e) {
      setNote(isLost(e) ? t("twoFactor.off.lost") : t("twoFactor.off.refused", { reason: problemText(e) }));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      cross={false}
      title={t("tfaRule.reset.title")}
      onClose={() => {
        if (!busy) onClose();
      }}
      onEnter={() => void send()}
      foot={
        <>
          <Button disabled={busy} onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button primary busy={busy} onClick={() => void send()}>
            {t("tfaRule.reset.action")}
          </Button>
        </>
      }
    >
      {note !== null && (
        <div className="nt err" role="alert">
          {note}
        </div>
      )}
      <p className="tfa-p">{t("tfaRule.reset.text", { login: user.login })}</p>
    </Dialog>
  );
}
