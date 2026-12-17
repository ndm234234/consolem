import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getAccess, listAccessUsers, testActAs } from "../core/api/gen/contract";
import { drafts, dropDraft } from "../core/draft/drafts";
import { useT } from "../core/i18n/I18n";
import { useProblemText } from "../core/i18n/useProblemText";
import { meQuery } from "../core/kinds/queries";
import { embedded, place } from "../core/place/place";
import { dropAccessDraft } from "../sections/access/draftStore";
import { toast } from "../ui/toasts";

/** «Войти как»: учебный сервер меняет пользователя, данные остаются. Список есть только на учебном сайте (demo: true).
 * В учебном режиме «Обучения» на рабочей системе и на ней самой списка нет. */
export function ActAs() {
  return place().demo && embedded() ? <Choice /> : null;
}

function Choice() {
  const t = useT();
  const client = useQueryClient();
  const problemText = useProblemText();
  const login = useQuery(meQuery).data?.login ?? "";
  // На каждую роль — один человек: учебных пользователей сотни, а смотрят права роли
  const offers = useQuery({
    queryKey: ["actAs"],
    queryFn: async () => {
      const [{ roles }, { items }] = await Promise.all([getAccess(), listAccessUsers({ limit: 1000 })]);
      return roles.flatMap(({ id, name }) => {
        const user = items.find((u) => u.enabled && u.roleIds[0] === id);
        return user ? [{ login: user.login, label: `${name} · ${user.login}` }] : [];
      });
    },
  }).data;
  if (!offers?.length) return null;
  const pick = async (next: string) => {
    try {
      await testActAs({ login: next });
      // Правки прежнего пользователя новому не достаются
      for (const uid of Object.keys(drafts.getState().drafts)) dropDraft(uid);
      dropAccessDraft();
      await client.invalidateQueries();
      toast(t("rights.actAs.done", { login: next }));
    } catch (e) {
      toast(problemText(e));
    }
  };
  return (
    <label>
      <span>{t("rights.actAs")}</span>
      <select value={login} onChange={(e) => void pick(e.target.value)}>
        {!offers.some((o) => o.login === login) && <option value={login}>{login}</option>}
        {offers.map((o) => (
          <option key={o.login} value={o.login}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
