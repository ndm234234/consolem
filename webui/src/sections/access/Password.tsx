import { useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import "./user.css";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { Icon } from "../../ui/Icon";
import { toast } from "../../ui/toasts";
import { useAccess } from "./AccessProvider";
import { againProblem, makePassword, passwordProblem, passwordRules } from "./checks";
import { Foot, Labeled, SwitchLine } from "./Controls";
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
  /** Пароль второй раз */
  again: string;
  onChange: (v: { password?: string; again?: string }) => void;
}
/** Новый пароль и он же ещё раз: показать, придумать, правила политики. */
export function PasswordField({ login, value, again, error, tried = false, onlyTried = false, onChange }: FieldProps) {
  const t = useT();
  const { passwordPolicy } = useAccessReference();
  const [shown, setShown] = useState(false);
  const [touched, setTouched] = useState(false);
  const [repeated, setRepeated] = useState(false);
  const put = (password: string) => {
    setTouched(true);
    onChange({ password });
  };
  const differs = againProblem(value, again);
  return (
    <div className="acc-wz-f" style={{ marginBlockStart: 12 }}>
      <div className="acc-pwd-two">
        <div>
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
                    setTouched(true);
                    const password = makePassword(Math.max(10, passwordPolicy.minLength));
                    onChange({ password, again: password });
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
        </div>
        <div>
          <Labeled label={t("access.password.again")}>
            {(id) => (
              <input
                id={id}
                type={shown ? "text" : "password"}
                autoComplete="new-password"
                value={again}
                onChange={(e) => {
                  setRepeated(true);
                  onChange({ again: e.target.value });
                }}
              />
            )}
          </Labeled>
          <div className="fld-err">{((repeated && !onlyTried) || tried) && differs && t(differs)}</div>
        </div>
      </div>
      <p className="acc-hint" style={{ marginBlockStart: 8 }}>
        {t("access.password.note")}
      </p>
    </div>
  );
}

/** «Сменить пароль при следующем входе». Действует вместе с новым паролем, без него недоступен. */
export function MustChange({ on, ready, onChange }: { on: boolean; ready: boolean; onChange: (on: boolean) => void }) {
  const t = useT();
  const { feature } = useSystem();
  if (!feature("accessPasswordChange")) return null;
  return (
    <SwitchLine
      on={ready && on}
      label={t("access.password.mustChange")}
      disabled={!ready}
      title={ready ? undefined : t("access.password.mustChangeFirst")}
      onChange={onChange}
    />
  );
}

/** Новый пароль пользователя. Свой — вместе с текущим. */
export function PasswordDialog({ user, onClose }: { user: User; onClose: () => void }) {
  const t = useT();
  const { feature } = useSystem();
  const { change, myId } = useAccess();
  const { passwordPolicy } = useAccessReference();
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [old, setOld] = useState("");
  const [must, setMust] = useState(!!user.mustChangePassword);
  const [tried, setTried] = useState(false);
  const me = user.id === myId;
  const checked = feature("accessPasswordChange");
  const asksOld = me && checked && user.hasPassword !== false;
  const noOld = asksOld && !old;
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
            if (why || againProblem(password, again) || noOld) return;
            const draft = {
              password,
              ...(checked && { mustChangePassword: must && !me }),
              ...(asksOld && { oldPassword: old }),
            };
            if (!change(patchUsers(user.id, () => draft))) return;
            onClose();
            toast(t("access.password.drafted"));
          }}
        />
      }
    >
      {asksOld && (
        <div className="acc-wz-f" style={{ marginBlockStart: 12 }}>
          <Labeled label={t("access.password.current")}>
            {(id) => (
              <input
                id={id}
                type="password"
                autoComplete="current-password"
                value={old}
                onChange={(e) => setOld(e.target.value)}
              />
            )}
          </Labeled>
          <div className="fld-err">{tried && noOld && t("access.fillIn")}</div>
        </div>
      )}
      <PasswordField
        login={user.login}
        value={password}
        error={why && t(why)}
        tried={tried}
        onlyTried
        again={again}
        onChange={(v) => {
          if (v.password !== undefined) setPassword(v.password);
          if (v.again !== undefined) setAgain(v.again);
        }}
      />
      {!me && <MustChange on={must} ready={!!password} onChange={setMust} />}
    </Dialog>
  );
}
