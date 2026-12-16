import { useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { Icon } from "../../ui/Icon";
import { toast } from "../../ui/toasts";
import { useAccess } from "./AccessProvider";
import { makePassword, passwordProblem, passwordRules } from "./checks";
import { Foot, Labeled } from "./Controls";
import { patchUsers } from "./edits";
import type { User } from "./model";
import { useAccessReference } from "./useWords";

interface FieldProps {
  login: string;
  value: string;
  error?: string | null;
  /** Ошибку показать сразу, а не после правки */
  tried?: boolean;
  /** Ошибку — только после попытки сохранить: окно «Пароль пользователя» в старой */
  onlyTried?: boolean;
  onChange: (v: string) => void;
}
/** Поле пароля: показать, придумать, правила политики. */
export function PasswordField({ login, value, error, tried = false, onlyTried = false, onChange }: FieldProps) {
  const t = useT();
  const { passwordPolicy } = useAccessReference();
  const [shown, setShown] = useState(false);
  const [touched, setTouched] = useState(false);
  const put = (password: string) => {
    setTouched(true);
    onChange(password);
  };
  return (
    <div className="acc-wz-f" style={{ marginBlockStart: 12 }}>
      <Labeled label={t("access.password.label")}>
        {(id) => (
          <div className="acc-pwd">
            <input
              id={id}
              type={shown ? "text" : "password"}
              autoComplete="new-password"
              value={value}
              onChange={(e) => put(e.target.value)}
            />
            <Button small onClick={() => setShown(!shown)}>
              {t(shown ? "common.hide" : "access.password.show")}
            </Button>
            <Button
              small
              onClick={() => {
                setShown(true);
                put(makePassword(Math.max(10, passwordPolicy.minLength)));
              }}
            >
              {t("access.password.make")}
            </Button>
          </div>
        )}
      </Labeled>
      <div className="acc-rules">
        {passwordRules(passwordPolicy, value, login).map(([key, ok]) => (
          <span key={key} className={value ? (ok ? "ok" : "bad") : ""}>
            {ok && value && <Icon name="check" size={12} />}
            {`${ok && value ? "" : "•"} ${t(key, { n: passwordPolicy.minLength })}`}
          </span>
        ))}
      </div>
      <div className="fld-err">{((touched && !onlyTried) || tried) && error}</div>
      <p className="acc-hint" style={{ marginBlockStart: 8 }}>
        {t("access.password.note")}
      </p>
    </div>
  );
}

export function PasswordDialog({ user, onClose }: { user: User; onClose: () => void }) {
  const t = useT();
  const { change } = useAccess();
  const { passwordPolicy } = useAccessReference();
  const [password, setPassword] = useState("");
  const [tried, setTried] = useState(false);
  const why = passwordProblem(passwordPolicy, password, user.login);
  return (
    <Dialog
      title={t("access.password.title", { login: user.login })}
      onClose={onClose}
      foot={
        <Foot
          action={t("access.toDraft")}
          onClose={onClose}
          onDone={() => {
            setTried(true);
            if (why || !change(patchUsers(user.id, () => ({ password })))) return;
            onClose();
            toast(t("access.password.drafted"));
          }}
        />
      }
    >
      <PasswordField
        login={user.login}
        value={password}
        error={why && t(why)}
        tried={tried}
        onlyTried
        onChange={setPassword}
      />
    </Dialog>
  );
}
