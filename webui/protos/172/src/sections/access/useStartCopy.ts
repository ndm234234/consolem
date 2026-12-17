import { useAccess } from "./AccessProvider";
import { copyForm } from "./copyUser";
import type { User } from "./model";
import { useFreeLogin } from "./useLoginRules";
import { startWizard } from "./wizardStore";

/** «Создать копию…»: мастер с ролями, группами и лимитами пользователя; начатый о другом сначала спросит. */
export function useStartCopy() {
  const { state, today, admin } = useAccess();
  const free = useFreeLogin();
  return (user: User) =>
    startWizard("user", copyForm(state, user, { today, admin, login: free() }), (f) => f.copy?.userId === user.id);
}
