import { useT } from "../../core/i18n/I18n";
import { Icon } from "../../ui/Icon";
import { useAccess } from "./AccessProvider";
import { loginRules } from "./loginRules";
import { useLoginRules } from "./useLoginRules";

/** Требования к логину под полем. Система ничего не требует — их нет. */
export function LoginHints({ login }: { login: string }) {
  const t = useT();
  const { state } = useAccess();
  const list = loginRules(useLoginRules(), login, state.roles);
  if (!list.length) return null;
  return (
    <div className="acc-rules">
      {list.map(({ text, values, ok }) => (
        <span key={text} className={login ? (ok ? "ok" : "bad") : ""}>
          {ok && login && <Icon name="check" size={12} />}
          {`${ok && login ? "" : "•"} ${t(text, values)}`}
        </span>
      ))}
    </div>
  );
}
