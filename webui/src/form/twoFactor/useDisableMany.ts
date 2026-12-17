import { useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { toast } from "../../ui/toasts";
import type { Person } from "./queries";
import { isLost, useTwoFactorCommands } from "./useCommands";

export interface Problems {
  title: string;
  list: string[];
}
/** Выключить 2FA списку пользователей. Ответ — у кого она осталась; null — сервер не выполнил команду. */
export function useDisableMany() {
  const t = useT();
  const problemText = useProblemText();
  const { disable } = useTwoFactorCommands();
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<Problems | null>(null);
  const run = async (people: readonly Person[]): Promise<Person[] | null> => {
    setBusy(true);
    setProblems(null);
    try {
      const results = await disable(people.map((p) => ({ userId: p.id })));
      const left = people.filter((p) => !["ok", "notEnabled"].includes(results.get(p.id) ?? ""));
      const done = people.filter((p) => results.get(p.id) === "ok").length;
      if (done) toast(t("twoFactor.users.offDone", { n: done }));
      else if (!left.length) toast(t("twoFactor.users.offWas"));
      if (left.length)
        setProblems({
          title: t("twoFactor.users.offLeft", { n: left.length }),
          list: left.map(({ id, login }) =>
            t(results.get(id) === "userNotFound" ? "twoFactor.row.missing" : "twoFactor.row.offFailed", { login }),
          ),
        });
      return left;
    } catch (e) {
      setProblems({
        title: isLost(e) ? t("twoFactor.off.lost") : t("twoFactor.off.refused", { reason: problemText(e) }),
        list: [],
      });
      return null;
    } finally {
      setBusy(false);
    }
  };
  return { busy, problems, run };
}
