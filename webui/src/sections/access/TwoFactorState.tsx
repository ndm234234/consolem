import { useT } from "../../core/i18n/I18n";
import { useTwoFactorScope } from "../../form/twoFactor/scope";
import { useAccess } from "./AccessProvider";
import type { User } from "./model";
import { isExempt, needOf, stateOf } from "./twoFactorNeed";

/** Состояние 2FA пользователя: в списке и в карточке одними словами. */
export function TwoFactorMark({ user }: { user: User }) {
  const t = useT();
  const { state, today } = useAccess();
  const need = needOf(state, user, today, useTwoFactorScope());
  const at = stateOf(user, need);
  if (at === "unknown") return <span className="sub">—</span>;
  if (at === "on") return <span className="bd">{t("tfaRule.state.on")}</span>;
  if (at === "wait") return <span className="acc-chip warn sm">{t("tfaRule.state.wait")}</span>;
  return <span className="sub">{t(isExempt(user, need) ? "tfaRule.state.exempt" : "tfaRule.state.off")}</span>;
}
