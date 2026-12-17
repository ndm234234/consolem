import type { ReactNode } from "react";
import { useT } from "../../core/i18n/I18n";
import { Button } from "../../ui/Button";
import { inGroups } from "./otpauth";
import { QrCode } from "./QrCode";
import { useCopyKeys } from "./useCommands";

interface Props {
  login: string;
  /** Нет — сервер ещё не ответил: место под ключ уже занято */
  secret: string | undefined;
  onCopied: () => void;
  children?: ReactNode;
}
/** Ключ пользователя: QR-код, тот же ключ текстом и «Копировать». */
export function KeyView({ login, secret, onCopied, children }: Props) {
  const t = useT();
  const copy = useCopyKeys();
  return (
    <div className="tfa-key" aria-busy={secret === undefined}>
      <div className="tfa-pic">{secret !== undefined && <QrCode secret={secret} login={login} />}</div>
      <div className="tfa-side">
        <div>
          <div className="tfa-lb">{t("twoFactor.key")}</div>
          <code className="tfa-code" dir="ltr">
            {secret === undefined ? t("common.loading") : inGroups(secret)}
          </code>
          <Button
            small
            disabled={secret === undefined}
            onClick={() => {
              if (secret !== undefined) void copy(secret, 1).then((ok) => ok && onCopied());
            }}
          >
            {t("ui.copy")}
          </Button>
        </div>
        {children}
      </div>
    </div>
  );
}
