import "./twoFactor.css";
import { useRef, useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { toast } from "../../ui/toasts";
import { CODE_LENGTH, CodeField } from "./CodeField";
import type { Target } from "./EnableWindow";
import { useTwoFactorRights } from "./queries";
import { isLost, useTwoFactorCommands } from "./useCommands";

/** Вопрос «Выключить вход по коду?». Без права на пользователей выключают себя, и только с кодом из приложения. */
export function DisableWindow({ user, onClose }: { user: Target; onClose: () => void }) {
  const t = useT();
  const problemText = useProblemText();
  const { disable } = useTwoFactorCommands();
  const { myId, manager } = useTwoFactorRights();
  const mine = myId === user.id;
  const asksCode = mine && !manager;
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const ok = useRef<HTMLButtonElement>(null);
  const why = asksCode && code.length < CODE_LENGTH ? t("twoFactor.codeFirst") : undefined;
  const send = async () => {
    if (busy || why !== undefined) return;
    setBusy(true);
    setNote(null);
    setWrong(false);
    try {
      const result = (await disable([{ userId: user.id, ...(asksCode && { code }) }])).get(user.id);
      if (result === "ok" || result === "notEnabled") {
        onClose();
        toast(t(result === "ok" ? "twoFactor.off.done" : "twoFactor.off.was", { login: user.login }));
      } else if (result === "wrongCode" && asksCode) {
        setWrong(true);
        input.current?.focus();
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
      title={t("twoFactor.off.title")}
      focus={asksCode ? input : ok}
      onClose={() => {
        if (!busy) onClose();
      }}
      onEnter={() => void send()}
      foot={
        <>
          <Button disabled={busy} title={busy ? t("twoFactor.off.wait") : undefined} onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button
            ref={ok}
            primary
            busy={busy}
            disabled={why !== undefined}
            title={busy ? t("twoFactor.off.wait") : why}
            onClick={() => void send()}
          >
            {t("twoFactor.off.action")}
          </Button>
        </>
      }
    >
      {note !== null && (
        <div className="nt err" role="alert">
          {note}
        </div>
      )}
      <p className="tfa-p">{t(mine ? "twoFactor.off.mine" : "twoFactor.off.other", { login: user.login })}</p>
      <p className="tfa-p">{t("twoFactor.off.key")}</p>
      {asksCode && (
        <CodeField
          value={code}
          input={input}
          error={wrong ? t("twoFactor.wrongCode") : null}
          onChange={(next) => {
            setCode(next);
            setWrong(false);
          }}
        />
      )}
    </Dialog>
  );
}
