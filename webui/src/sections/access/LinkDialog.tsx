import { useId, useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Dialog } from "../../ui/Dialog";
import { toast } from "../../ui/toasts";
import { useAccess } from "./AccessProvider";
import { linkUser, ownRolesOf, rolesAfter, unlinkUser, type Entry } from "./catalogLink";
import { modeOf } from "./catalogModes";
import { againProblem, passwordProblem } from "./checks";
import { Foot } from "./Controls";
import { catalogOf, roleOf, type AccessState, type User } from "./model";
import { MustChange, PasswordField } from "./Password";
import { PersonPicker } from "./PersonPicker";
import { useSavedCatalogs } from "./useCatalogUsers";
import { useAccessReference } from "./useWords";
import "./catalog.css";

const namesOf = (s: AccessState, ids: readonly string[]) =>
  ids.map((id) => `«${roleOf(s, id)?.name ?? id}»`).join(", ");

/** «Связать с LDAP» и «Изменить связь»: запись каталога и что станет с ролями. */
export function LinkDialog({ user, onClose }: { user: User; onClose: () => void }) {
  const t = useT();
  const group = useId();
  const { state, change } = useAccess();
  const catalogs = useSavedCatalogs();
  const mine = catalogs.find((c) => c.id === user.catalogId);
  const [catalogId, setCatalogId] = useState(mine?.id ?? catalogs[0]?.id ?? "");
  const [entry, setEntry] = useState<Entry | null>(null);
  const [replace, setReplace] = useState(false);
  const catalog = catalogOf(state, catalogId);
  const own = catalog ? ownRolesOf(state, catalog) : [];
  const edit = entry && linkUser(user.id, catalogId, entry, replace);
  const after = edit ? edit(state) : null;
  const roles = after ? rolesAfter(after, user.id) : [];
  const choice = (on: boolean, text: string, note: string) => (
    <label className="acc-chk">
      <input type="radio" name={group} checked={replace === on} onChange={() => setReplace(on)} />
      <span>
        {text}
        <small className="acc-cmt">{note}</small>
      </span>
    </label>
  );
  return (
    <Dialog
      wide
      firm
      title={t(user.catalogId ? "ldap.link.changeTitle" : "ldap.link.title", { login: user.login })}
      onClose={onClose}
      foot={
        <Foot
          action={t("access.toDraft")}
          disabled={!edit}
          onClose={onClose}
          onDone={() => {
            if (!edit || !change(edit)) return;
            onClose();
            toast(t("ldap.link.done", { login: user.login, ldap: entry.login }));
          }}
        />
      }
    >
      <PersonPicker
        catalogId={catalogId}
        entry={entry}
        selfId={user.id}
        onChange={(id, picked) => {
          setCatalogId(id);
          setEntry(picked);
        }}
      />
      <div className="ldap-roles" role="radiogroup" aria-label={t("ldap.link.roles")}>
        {choice(
          false,
          t("ldap.link.keep"),
          user.roleIds.length ? namesOf(state, user.roleIds) : t("ldap.link.noOwnRoles"),
        )}
        {choice(
          true,
          t("ldap.link.replace"),
          own.length
            ? namesOf(state, own)
            : t(catalog && modeOf(catalog) === "groups" ? "ldap.link.onlyGroups" : "ldap.link.noCatalogRoles"),
        )}
      </div>
      <p className="ldap-after" role="status">
        {after &&
          (roles.length ? (
            t("ldap.link.after", { list: namesOf(state, roles) })
          ) : (
            <span className="acc-bad">{t("ldap.link.afterNone")}</span>
          ))}
      </p>
      <p className="sub">{t(user.catalogId ? "ldap.link.noteChange" : "ldap.link.note", { login: user.login })}</p>
    </Dialog>
  );
}

/** «Отвязать»: без нового пароля пользователь не войдёт. */
export function UnlinkDialog({ user, onClose }: { user: User; onClose: () => void }) {
  const t = useT();
  const { feature } = useSystem();
  const { state, change } = useAccess();
  const { passwordPolicy } = useAccessReference();
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [must, setMust] = useState(feature("accessPasswordChange"));
  const [tried, setTried] = useState(false);
  const catalog = catalogOf(state, user.catalogId)?.name ?? "";
  const groups = state.groups.filter((g) => g.source?.catalogId === user.catalogId && g.memberIds.includes(user.id));
  const now = rolesAfter(state, user.id);
  const then = rolesAfter(unlinkUser(user.id, "-", false)(state), user.id);
  const lost = now.filter((id) => !then.includes(id));
  const why = passwordProblem(passwordPolicy, password, user.login);
  return (
    <Dialog
      title={t("ldap.unlink.title", { login: user.login })}
      onClose={onClose}
      foot={
        <Foot
          action={t("access.toDraft")}
          onClose={onClose}
          onDone={() => {
            setTried(true);
            if (why || againProblem(password, again)) return;
            if (!change(unlinkUser(user.id, password, must && feature("accessPasswordChange")))) return;
            onClose();
            toast(t("ldap.unlink.done", { login: user.login }));
          }}
        />
      }
    >
      <p>{t("ldap.unlink.note", { name: catalog, login: user.login })}</p>
      {groups.length > 0 && (
        <p>{t("ldap.unlink.groups", { n: groups.length, list: groups.map((g) => `«${g.name}»`).join(", ") })}</p>
      )}
      {lost.length > 0 && then.length > 0 && <p>{t("ldap.unlink.lost", { list: namesOf(state, lost) })}</p>}
      {!then.length && <div className="nt err">{t("ldap.unlink.none")}</div>}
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
      <MustChange on={must} ready={!!password} onChange={setMust} />
    </Dialog>
  );
}
