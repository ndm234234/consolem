import "./twoFactor.css";
import { useRef, useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { ProblemNote } from "./ProblemNote";
import type { Person } from "./queries";
import { useDisableMany } from "./useDisableMany";

/** Вопрос «Выключить 2FA у N пользователей?». Сервер выключил не всем — окно остаётся и называет, кому. */
export function DisableManyWindow({ people, onClose }: { people: readonly Person[]; onClose: () => void }) {
  const t = useT();
  const { busy, problems, run } = useDisableMany();
  const [left, setLeft] = useState(people);
  const ok = useRef<HTMLButtonElement>(null);
  const n = left.length;
  const wait = busy ? t("twoFactor.off.wait") : undefined;
  const send = async () => {
    if (busy) return;
    const rest = await run(left);
    if (rest?.length) setLeft(rest);
    else if (rest) onClose();
  };
  return (
    <Dialog
      cross={false}
      title={t("twoFactor.users.offAsk", { n })}
      focus={ok}
      onClose={() => {
        if (!busy) onClose();
      }}
      onEnter={() => void send()}
      foot={
        <>
          <Button disabled={busy} title={wait} onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button ref={ok} primary busy={busy} title={wait} onClick={() => void send()}>
            {t("twoFactor.users.offGo", { n })}
          </Button>
        </>
      }
    >
      {problems && <ProblemNote {...problems} />}
      <p className="tfa-p">{t("twoFactor.users.offText", { n })}</p>
      <p className="tfa-p">{t(n === 1 ? "twoFactor.off.key" : "twoFactor.off.keys")}</p>
    </Dialog>
  );
}
