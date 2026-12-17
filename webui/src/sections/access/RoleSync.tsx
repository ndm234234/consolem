import { useState, type ReactNode } from "react";
import { scheduleDelete } from "../../core/deletion/deletion";
import type { CatalogUser } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Button } from "../../ui/Button";
import { Confirm } from "../../ui/Confirm";
import { Dialog } from "../../ui/Dialog";
import { toast } from "../../ui/toasts";
import { useAccess } from "./AccessProvider";
import { addFromCatalog, refreshLinks, stillGone } from "./catalogLink";
import { isStrong } from "./catalogModes";
import { Foot, Labeled } from "./Controls";
import { deleteUsers, together, type Change } from "./edits";
import { List } from "./List";
import type { AccessRole, User } from "./model";
import { ReadErrors } from "./ReadErrors";
import { roleSync, type RoleSync as Plan } from "./roleDiff";
import { useCatalogPeople, useSavedCatalogs, useWholeCatalog } from "./useCatalogUsers";
import { useWords } from "./useWords";
import { someOf } from "./words";
import "./catalog.css";

/** «Синхронизировать с LDAP…» у роли: есть ли это действие и почему недоступно. */
export function useRoleSync(role: AccessRole) {
  const t = useT();
  const { can } = useSystem();
  const { admin } = useAccess();
  const on = useCatalogPeople() && can("applyAccess");
  const catalogs = useSavedCatalogs();
  const [open, setOpen] = useState(false);
  return {
    can: on && catalogs.length > 0,
    label: t("ldap.role"),
    off: admin ? undefined : t("ldap.role.guarded"),
    start: () => setOpen(true),
    window: open && <RoleSyncDialog role={role} onClose={() => setOpen(false)} />,
  };
}

/** Пользователи каталога → роль: кого добавить, у кого обновить связь, кого в каталоге больше нет. */
function RoleSyncDialog({ role, onClose }: { role: AccessRole; onClose: () => void }) {
  const t = useT();
  const words = useWords();
  const problemText = useProblemText();
  const { state, myId, today, change } = useAccess();
  const catalogs = useSavedCatalogs();
  const [catalogId, setCatalogId] = useState(catalogs[0]?.id ?? "");
  const [dropped, setDropped] = useState<ReadonlySet<string>>(new Set());
  const [refresh, setRefresh] = useState(true);
  const [remove, setRemove] = useState(true);
  const [asking, setAsking] = useState(false);
  const read = useWholeCatalog(catalogId, state);
  const catalog = catalogs.find((c) => c.id === catalogId);
  const whole = read.isFetching || !read.data || read.data.errors.length || !read.data.items.length ? null : read.data;
  const plan = whole && roleSync(state, role.id, catalogId, whole.items, myId, whole.seen);
  const add = plan?.add.filter((e) => !dropped.has(e.dn)) ?? [];
  const links = plan && refresh ? plan.refresh : [];
  const gone = plan && remove ? plan.gone : [];
  const done = () => {
    const edits: Change[] = [
      ...(links.length ? [refreshLinks(new Map(links.map((x) => [x.user.id, x.link])))] : []),
      ...(add.length ? [addFromCatalog(catalogId, add, [role.id], today)] : []),
    ];
    if (edits.length && !change(together(...edits))) return;
    onClose();
    if (edits.length) toast(t("ldap.role.done", { add: add.length, links: links.length }));
    const ids = gone.map((u) => u.id);
    if (ids.length)
      scheduleDelete(ids, t("ldap.role.removeLabel", { n: ids.length, name: catalog?.name ?? "" }), () => {
        // За время отсчёта права и связь могли смениться: судим заново
        let n = 0;
        const drop: Change = (s) => {
          const doomed = stillGone(s, gone, myId).map((u) => u.id);
          n = doomed.length;
          return n ? deleteUsers(doomed)(s) : s;
        };
        if (!change(drop)) return;
        if (n) toast(t("ldap.role.removed", { n }));
        if (n < ids.length) toast(t("ldap.role.stayed", { n: ids.length - n }));
      });
  };
  if (asking && gone.length > 0)
    return (
      <Confirm
        title={t("ldap.role.ask", { n: gone.length })}
        action={t("delete.action")}
        danger
        count={gone.length}
        countText={t("ldap.role.count")}
        onClose={() => setAsking(false)}
        onConfirm={done}
      >
        <p>{t("ldap.role.askNote", { name: catalog?.name ?? "" })}</p>
        <p>
          {someOf(
            gone.map((u) => u.login),
            words,
            10,
          )}
        </p>
        <p className="sub">{t("ldap.role.askDraft")}</p>
      </Confirm>
    );
  return (
    <Dialog
      wide
      firm
      title={t("ldap.role.title", { name: role.name })}
      onClose={onClose}
      foot={
        <Foot
          action={t("access.toDraft")}
          disabled={!add.length && !links.length && !gone.length}
          onClose={onClose}
          onDone={() => (gone.length ? setAsking(true) : done())}
        />
      }
    >
      <Labeled label={t("access.catalog")}>
        {(id) => (
          <select
            id={id}
            value={catalogId}
            onChange={(e) => {
              setCatalogId(e.target.value);
              setDropped(new Set());
            }}
          >
            {catalogs.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}
      </Labeled>
      <div className="ldap-role">
        {read.isFetching ? (
          <p className="sub" role="status">
            {t("ldap.people.reading")}
          </p>
        ) : read.error ? (
          <div className="nt err" role="status">
            {t("ldap.people.unread", { why: problemText(read.error) })}{" "}
            <Button small onClick={() => void read.refetch()}>
              {t("common.retry")}
            </Button>
          </div>
        ) : !plan ? (
          <>
            <ReadErrors errors={read.data?.errors ?? []} />
            {!read.data?.errors.length && <div className="nt err">{t("ldap.read.empty")}</div>}
            <p>
              {t("ldap.role.stopped")}{" "}
              <Button small onClick={() => void read.refetch()}>
                {t("common.retry")}
              </Button>
            </p>
          </>
        ) : (
          <Sections
            plan={plan}
            role={role}
            added={add.length}
            dropped={dropped}
            onDrop={setDropped}
            refresh={refresh}
            onRefresh={setRefresh}
            remove={remove}
            onRemove={setRemove}
          />
        )}
      </div>
    </Dialog>
  );
}

interface SectionsProps {
  plan: Plan;
  role: AccessRole;
  added: number;
  /** С кого сняли галочку: DN */
  dropped: ReadonlySet<string>;
  onDrop: (dropped: ReadonlySet<string>) => void;
  refresh: boolean;
  onRefresh: (on: boolean) => void;
  remove: boolean;
  onRemove: (on: boolean) => void;
}
function Sections({ plan, role, added, dropped, onDrop, refresh, onRefresh, remove, onRemove }: SectionsProps) {
  const t = useT();
  const words = useWords();
  const turn = (e: CatalogUser, on: boolean) => {
    const next = new Set(dropped);
    if (on) next.delete(e.dn);
    else next.add(e.dn);
    onDrop(next);
  };
  const logins = (users: readonly Pick<User, "login">[]) =>
    someOf(
      users.map((u) => u.login),
      words,
      10,
    );
  const check = (on: boolean, put: (on: boolean) => void, text: string): ReactNode => (
    <label className="acc-chk">
      <input type="checkbox" checked={on} onChange={(e) => put(e.target.checked)} /> {text}
    </label>
  );
  const nothing = !plan.add.length && !plan.refresh.length && !plan.gone.length;
  return (
    <>
      {isStrong(role) && added > 0 && <div className="nt err">{t("ldap.role.strong", { n: added })}</div>}
      {nothing && <p>{t("ldap.role.nothing")}</p>}
      {plan.gone.length + plan.kept.length > 0 && (
        <section>
          <h3>{t("ldap.role.gone", { n: plan.gone.length + plan.kept.length })}</h3>
          {plan.gone.length > 0 && (
            <>
              {check(remove, onRemove, t("ldap.role.remove", { n: plan.gone.length }))}
              <p className="sub">{logins(plan.gone)}</p>
            </>
          )}
          {plan.kept.map(({ user, why }) => (
            <p key={user.id} className="sub">
              {t("ldap.role.kept", { login: user.login, why: t(`ldap.kept.${why}`) })}
            </p>
          ))}
        </section>
      )}
      {plan.refresh.length > 0 && (
        <section>
          <h3>{t("ldap.role.refresh", { n: plan.refresh.length })}</h3>
          {check(refresh, onRefresh, t("ldap.role.refreshDo"))}
          <p className="sub">{logins(plan.refresh.map((x) => x.user))}</p>
        </section>
      )}
      {plan.add.length > 0 && (
        <section>
          <h3>{t("ldap.role.add", { n: added, all: plan.add.length })}</h3>
          <List
            name="acc:roleSync"
            items={plan.add}
            text={(e) => [e.login, e.name, e.dn]}
            placeholder={t("ldap.people.find")}
            empty=""
            unit="access.unit.users"
            className="acc-tbl ldap-people"
            bar={(found) => (
              <div className="ldap-all">
                {check(
                  found.every((e) => !dropped.has(e.dn)),
                  (on) => {
                    const next = new Set(dropped);
                    for (const e of found)
                      if (on) next.delete(e.dn);
                      else next.add(e.dn);
                    onDrop(next);
                  },
                  t("ldap.role.pickAll", { n: found.length }),
                )}
              </div>
            )}
            head={() => (
              <tr>
                <th className="acc-ck" />
                <th>{t("ldap.login")}</th>
                <th>{t("access.name")}</th>
                <th className="ldap-wide">{"DN"}</th>
              </tr>
            )}
            row={(e) => (
              <tr key={e.dn} className="click" onClick={() => turn(e, dropped.has(e.dn))}>
                <td className="acc-ck">
                  <input
                    type="checkbox"
                    aria-label={e.login}
                    checked={!dropped.has(e.dn)}
                    onChange={(event) => turn(e, event.target.checked)}
                    onClick={(event) => event.stopPropagation()}
                  />
                </td>
                <td>{e.login}</td>
                <td>{e.name}</td>
                <td className="sub ldap-dn" data-tip={e.dn}>
                  <span>{e.dn}</span>
                </td>
              </tr>
            )}
          />
        </section>
      )}
      {plan.taken.length > 0 && (
        <section>
          <h3>{t("ldap.role.taken", { n: plan.taken.length })}</h3>
          <p className="sub">{t("ldap.role.takenNote", { list: logins(plan.taken) })}</p>
        </section>
      )}
      {plan.other.length > 0 && (
        <section>
          <h3>{t("ldap.role.other", { n: plan.other.length })}</h3>
          <p className="sub">{t("ldap.role.otherNote", { list: logins(plan.other) })}</p>
        </section>
      )}
    </>
  );
}
