import "./twoFactor.css";
import { useEffect, useRef, useState } from "react";
import { createTwoFactorSecret } from "../../core/api/gen/contract";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { toast } from "../../ui/toasts";
import { CloseQuestion } from "./CloseQuestion";
import { CODE_LENGTH, CodeField } from "./CodeField";
import { afterAnswer, inForce, type KeyState } from "./keyState";
import { KeyView } from "./KeyView";
import { useTwoFactorRights } from "./queries";
import { isLost, useKeepPage, useTwoFactorCommands } from "./useCommands";

export interface Target {
  id: string;
  login: string;
}
interface Props {
  user: Target;
  /** Окно живёт в оболочке: переход на другую страницу его не закрывает */
  inShell?: boolean;
  onClose: () => void;
}
/**
 * «Включить 2FA»: сервер даёт ключ, консоль показывает его один раз, затем включает. Себе — только с верным
 * кодом из приложения: ошибка в ключе не закроет вход.
 */
export function EnableWindow({ user, inShell, onClose }: Props) {
  const t = useT();
  const problemText = useProblemText();
  const { enable } = useTwoFactorCommands();
  const mine = useTwoFactorRights().myId === user.id;
  const [key, setKey] = useState<{ secret: string } | { error: unknown } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<KeyState>("ready");
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [copied, setCopied] = useState(false);
  const [asking, setAsking] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let gone = false;
    createTwoFactorSecret({ userId: user.id }).then(
      ({ secret }) => {
        if (!gone) setKey({ secret });
      },
      (error: unknown) => {
        if (!gone) setKey({ error });
      },
    );
    return () => {
      gone = true;
    };
  }, [user.id, attempt]);

  const secret = key && "secret" in key ? key.secret : undefined;
  const over = state === "already" || state === "probably" || state === "missing";
  const why =
    secret === undefined
      ? t("twoFactor.noKeyYet")
      : mine && code.length < CODE_LENGTH
        ? t("twoFactor.codeFirst")
        : undefined;
  const held = useKeepPage(busy || (inForce(state) && !copied), inShell);
  // Пока сервер включает, ключ нельзя потерять
  const close = () => {
    if (busy) return;
    if (inForce(state) && !copied) setAsking(true);
    else onClose();
  };
  const send = async () => {
    if (busy || over || why !== undefined || secret === undefined) return;
    setBusy(true);
    setRefusal(null);
    try {
      const results = await enable([{ userId: user.id, secret, ...(mine && { code }) }]);
      const next = afterAnswer(state, results.get(user.id));
      if (next === "on") {
        onClose();
        toast(t("twoFactor.on.done", { login: user.login }));
        return;
      }
      setState(next);
      if (next === "wrongCode") input.current?.focus();
    } catch (e) {
      if (isLost(e)) setState("lost");
      else setRefusal(t("twoFactor.on.refused", { reason: problemText(e) }));
    } finally {
      setBusy(false);
    }
  };
  const note =
    refusal ??
    (state === "already" || state === "probably" || state === "missing" || state === "failed" || state === "lost"
      ? t(`twoFactor.one.${state}`)
      : null);
  const steps = mine
    ? (["twoFactor.mine.1", "twoFactor.mine.2", "twoFactor.mine.3"] as const)
    : (["twoFactor.other.1", "twoFactor.other.2", "twoFactor.other.3"] as const);
  return (
    <>
      <Dialog
        firm
        className="tfa-box"
        title={t("twoFactor.on.title", { login: user.login })}
        onClose={close}
        onEnter={() => void send()}
        {...(mine && { focus: input })}
        foot={
          over ? (
            <Button primary onClick={close}>
              {t("common.close")}
            </Button>
          ) : (
            <>
              <Button disabled={busy} title={busy ? t("twoFactor.on.wait") : undefined} onClick={close}>
                {t("common.cancel")}
              </Button>
              <Button
                primary
                busy={busy}
                disabled={why !== undefined}
                title={busy ? t("twoFactor.on.wait") : why}
                onClick={() => void send()}
              >
                {t("twoFactor.on.action")}
              </Button>
            </>
          )
        }
      >
        {note !== null && (
          <div className={state === "probably" && refusal === null ? "nt" : "nt err"} role="alert">
            {note}
          </div>
        )}
        {key && "error" in key ? (
          <div className="nt err" role="alert">
            {t("twoFactor.noKey", { reason: problemText(key.error) })}{" "}
            <Button
              small
              onClick={() => {
                setKey(null);
                setAttempt(attempt + 1);
              }}
            >
              {t("common.retry")}
            </Button>
          </div>
        ) : (
          state !== "already" &&
          state !== "missing" && (
            <>
              <div className="nt">{t("twoFactor.once")}</div>
              <KeyView login={user.login} secret={secret} onCopied={() => setCopied(true)}>
                <ol className="tfa-steps">
                  {steps.map((step) => (
                    <li key={step}>{t(step, { login: user.login })}</li>
                  ))}
                </ol>
                {mine && state !== "probably" && (
                  <CodeField
                    value={code}
                    input={input}
                    error={state === "wrongCode" ? t("twoFactor.wrongCode") : null}
                    onChange={(next) => {
                      setCode(next);
                      if (state === "wrongCode") setState("ready");
                    }}
                  />
                )}
              </KeyView>
            </>
          )
        )}
      </Dialog>
      {(asking || held) && <CloseQuestion n={1} held={held} onStay={() => setAsking(false)} onLeave={onClose} />}
    </>
  );
}
