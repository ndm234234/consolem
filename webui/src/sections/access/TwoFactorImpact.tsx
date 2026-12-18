import { useT } from "../../core/i18n/I18n";
import { useTwoFactorScope } from "../../form/twoFactor/scope";
import { useAccess } from "./AccessProvider";
import { userOf } from "./model";
import { needOf } from "./twoFactorNeed";
import { useWords } from "./useWords";
import { someOf } from "./words";

/** Кому черновик добавляет требование 2FA и у кого снимает. null — никому. */
export function useTwoFactorImpact() {
  const { server, state, today } = useAccess();
  const scope = useTwoFactorScope();
  const asked: string[] = [];
  const freed: string[] = [];
  // Выключенные тоже: QR-код они получат, когда их включат. Так числа плана совпадают с числами роли
  for (const user of state.users) {
    const old = userOf(server, user.id);
    const was = !!old && needOf(server, old, today, scope).required;
    const is = needOf(state, user, today, scope).required;
    if (is && !was && !user.twoFactorEnabled) asked.push(user.login);
    if (was && !is) freed.push(user.login);
  }
  return asked.length || freed.length ? { asked, freed } : null;
}

/** Строки плана о 2FA: что изменится при следующем входе. */
export function TwoFactorImpact() {
  const t = useT();
  const words = useWords();
  const impact = useTwoFactorImpact();
  if (!impact) return null;
  const { asked, freed } = impact;
  return (
    <>
      {asked.length > 0 && (
        <p className="sub">{t("tfaRule.impact.asked", { n: asked.length, list: someOf(asked, words) })}</p>
      )}
      {freed.length > 0 && (
        <p className="sub">{t("tfaRule.impact.freed", { n: freed.length, list: someOf(freed, words) })}</p>
      )}
    </>
  );
}
