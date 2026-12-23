import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { toast } from "../../ui/toasts";
import { useAccess } from "./AccessProvider";
import { againProblem, emailProblem, loginProblem, passwordProblem } from "./checks";
import { SwitchLine } from "./Controls";
import { CopyNote, GroupPicks } from "./CopyParts";
import { liveForm, roleTerms, rolesVia } from "./copyUser";
import { addMembers, addUser, newUser, toggle, together } from "./edits";
import { LoginHints } from "./LoginHints";
import { addLinkedUser, groupsWith, ownRolesOf, type Entry } from "./catalogLink";
import { catalogOf, omit, roleOf, type User, type UserGroup } from "./model";
import { NEW_USER, type NewUserForm } from "./newUserForm";
import { isPast } from "./people";
import { MustChange, PasswordField } from "./Password";
import { PersonPicker } from "./PersonPicker";
import { RolePicks } from "./RolePicks";
import { useCatalogPeople, useSavedCatalogs } from "./useCatalogUsers";
import { MAX_SESSIONS, sessionCount } from "./sessions";
import { useGo } from "./useGo";
import { useLoginProblem } from "./useLoginRules";
import { useAccessReference, useDate } from "./useWords";
import { Summary, TermField, useProblem, Wizard, WizardField } from "./Wizard";
import { dropWizard, useForm, type Forms } from "./wizardStore";
import "./catalog.css";

export const userOfForm = (f: NewUserForm, today: string, rest: Partial<User> = {}) =>
  newUser(f.login.trim(), {
    name: f.name.trim(),
    email: f.email.trim(),
    enabled: f.enabled,
    expiresDate: f.expires || null,
    webSessions: sessionCount(f.web),
    mobileSessions: sessionCount(f.mobile),
    createdDate: today,
    password: f.password,
    ...(f.mustChange && { mustChangePassword: true }),
    ...rest,
  });
/** Что не так в полях нового пользователя. */
function useUserErrors(f: NewUserForm, fromCatalog: boolean) {
  const t = useT();
  const { passwordPolicy } = useAccessReference();
  const problemOf = useLoginProblem();
  const { state, today } = useAccess();
  // Логин из каталога по требованиям к логину не проверяют: только занят он или нет
  const taken = loginProblem(f.login, state);
  return {
    login: fromCatalog ? taken && t(taken) : problemOf(f.login),
    email: emailProblem(f.email),
    password: passwordProblem(passwordPolicy, f.password, f.login),
    again: againProblem(f.password, f.again),
    expires: isPast(f.expires, today) ? ("access.datePast" as const) : null,
  };
}
/** Что мешает создать пользователя. */
export function useUserProblem(f: NewUserForm, fromCatalog = false): string | null {
  const t = useT();
  const problem = useProblem();
  const bad = useUserErrors(f, fromCatalog);
  const login =
    bad.login &&
    t("access.fieldProblem", {
      field: t("access.login"),
      why: bad.login.charAt(0).toLowerCase() + bad.login.slice(1),
    });
  const expires = problem("access.accountTermTitle", bad.expires);
  // Имя, e-mail и пароль — у каталога
  if (fromCatalog) return login || expires;
  return (
    login ??
    problem("access.email", bad.email) ??
    problem("access.password.label", bad.password) ??
    problem("access.password.again", bad.again) ??
    expires
  );
}

interface FieldsProps {
  value: NewUserForm;
  /** Спросить лимиты подключений */
  limits?: boolean;
  /** Пользователь каталога: имя, e-mail и пароль хранит каталог */
  fromCatalog?: boolean;
  onChange: (patch: Partial<NewUserForm>) => void;
}
export function UserFields({ value, limits = false, fromCatalog = false, onChange }: FieldsProps) {
  const t = useT();
  const { feature } = useSystem();
  const bad = useUserErrors(value, fromCatalog);
  const limit = (key: "web" | "mobile") => (
    <input
      type="number"
      min={0}
      max={MAX_SESSIONS}
      aria-label={t(key === "web" ? "access.limitWeb" : "access.limitMobile")}
      value={value[key]}
      onChange={(e) => onChange({ [key]: e.target.value })}
      onBlur={() => onChange({ [key]: String(sessionCount(value[key])) })}
    />
  );
  return (
    <>
      <div className="g" style={limits ? undefined : { marginBlockStart: 14 }}>
        <div>
          <WizardField
            plain
            label={t(fromCatalog ? "ldap.new.login" : "access.login")}
            value={value.login}
            error={bad.login}
            onChange={(login) => onChange({ login })}
          />
          {!fromCatalog && <LoginHints login={value.login.trim()} />}
        </div>
        {!fromCatalog && (
          <>
            <WizardField plain label={t("access.name")} value={value.name} onChange={(name) => onChange({ name })} />
            <WizardField
              plain
              label={t("access.email")}
              value={value.email}
              error={bad.email && t(bad.email)}
              onChange={(email) => onChange({ email })}
            />
          </>
        )}
        <div>
          <label>{t("access.state")}</label>
          <SwitchLine
            on={value.enabled}
            label={t("access.enabled")}
            style={{ padding: "6px 0" }}
            onChange={(enabled) => onChange({ enabled })}
          >
            {t(value.enabled ? "access.enabled" : "access.disabled")}
          </SwitchLine>
        </div>
        <WizardField
          plain
          type="date"
          label={t("access.accountUntil")}
          value={value.expires}
          error={bad.expires && t(bad.expires)}
          onChange={(expires) => onChange({ expires })}
        />
        {limits && feature("accessSessions") && (
          <div>
            <label>{t("access.sessionLimits")}</label>
            <div className="acc-pwd">
              {limit("web")}
              {limit("mobile")}
            </div>
            {sessionCount(value.web) > 0 && <p className="acc-hint">{t("access.sessionsNote")}</p>}
          </div>
        )}
      </div>
      {!fromCatalog && (
        <>
          <PasswordField
            login={value.login}
            value={value.password}
            again={value.again}
            error={bad.password && t(bad.password)}
            onChange={onChange}
          />
          <MustChange
            on={value.mustChange}
            ready={!!value.password}
            onChange={(mustChange) => onChange({ mustChange })}
          />
        </>
      )}
    </>
  );
}

const EMPTY: Forms["user"] = { ...NEW_USER, step: 0, touched: false, roleIds: [], until: "" };
/** «Новый пользователь»: учётная запись → роли → проверка. */
export function UserWizard() {
  const t = useT();
  const go = useGo();
  const date = useDate();
  const problem = useProblem();
  const { feature } = useSystem();
  const { state, today, admin, change } = useAccess();
  const catalogs = useSavedCatalogs();
  const people = useCatalogPeople();
  const { value, put } = useForm("user", EMPTY);
  const { step, until: asked, copy } = value;
  const { roleIds, offered, groups: joined } = liveForm(state, value, admin);
  // Система без сроков назначений (с 0.77.0): срока нет и в запросе
  const terms = feature("accessRoleUntil");
  const until = terms ? asked : "";
  const roleUntil = roleTerms(roleIds, until, terms ? copy?.roleUntil : undefined);
  const names = roleIds
    .map((id) => {
      const name = roleOf(state, id)?.name ?? id;
      const end = roleUntil[id];
      return copy && end ? t("lists.copy.roleUntil", { name, date: date(end) }) : name;
    })
    .join(", ");
  const groupLine = (g: UserGroup) => {
    const list = rolesVia([g], today).map((id) => roleOf(state, id)?.name ?? id);
    return list.length ? t("lists.copy.groupWith", { name: g.name, n: list.length, list: list.join(", ") }) : g.name;
  };
  const past = isPast(until, today);
  const pastOwn = !past && Object.values(roleUntil).some((d) => isPast(d, today));
  // Каталог могли удалить, пока мастер был свёрнут
  const ldap = value.ldap && catalogs.some((c) => c.id === value.ldap?.catalogId) ? value.ldap : null;
  const catalog = ldap && catalogOf(state, ldap.catalogId);
  const entry = ldap?.entry ?? null;
  // Роли групп каталога человек получит и без личных
  const groups = catalog && entry ? groupsWith(state, catalog, entry.login) : [];
  const viaGroups = [...new Set(groups.flatMap((g) => g.roleIds))];
  const pick = (catalogId: string, picked: Entry | null) => {
    const was = catalog ? ownRolesOf(state, catalog) : [];
    const next = catalogOf(state, catalogId);
    const own = picked && next ? ownRolesOf(state, next) : [];
    const mine = entry ? roleIds.filter((id) => !was.includes(id)) : roleIds;
    put({
      ldap: { catalogId, entry: picked },
      ...(picked && { login: picked.login, name: picked.name || picked.login }),
      roleIds: [...new Set([...mine, ...own])],
      touched: true,
    });
  };
  const problemOf = useUserProblem(value, !!ldap);
  const done = () => {
    const local = userOfForm(value, today, { roleIds, roleUntil });
    const user: User =
      ldap && entry
        ? {
            ...omit(local, "password", "mustChangePassword"),
            email: "",
            catalogId: ldap.catalogId,
            ldapLink: { login: entry.login, dn: entry.dn },
          }
        : local;
    const add = ldap ? addLinkedUser(user) : addUser(user);
    if (!change(together(add, ...joined.map((g) => addMembers(g.id, [user.id]))))) return;
    dropWizard("user");
    toast(t("access.userAdded", { login: user.login }));
    go(`user:${user.id}`, "account");
  };
  const summary: [string, string][] = [
    [t("access.login"), value.login.trim()],
    [t("access.name"), value.name.trim()],
    [t("access.email"), ldap ? "" : value.email.trim()],
    [t("access.source"), catalog && entry ? t("ldap.new.summary", { name: catalog.name, login: entry.login }) : ""],
    [t("access.state"), t(value.enabled ? "access.enabled" : "access.disabled")],
    [t("access.accountUntil"), value.expires && date(value.expires)],
    [t("access.password.label"), value.mustChange && !ldap ? t("access.password.mustChangeOn") : ""],
    [
      t("access.roles"),
      (names || t("access.none")) + (until && !copy ? ` · ${t("access.until", { date: date(until) })}` : ""),
    ],
    [t("access.groups"), joined.map(groupLine).join(", ")],
    ...(copy && feature("accessSessions") && (sessionCount(value.web) > 0 || sessionCount(value.mobile) > 0)
      ? ([
          [
            t("access.sessions"),
            t("lists.copy.limits", { web: sessionCount(value.web), mobile: sessionCount(value.mobile) }),
          ],
        ] as [string, string][])
      : []),
  ];
  return (
    <Wizard
      id="user"
      title={t("access.newUser")}
      at={step}
      onStep={(to) => put({ step: to })}
      sum={[value.login.trim(), t("access.roleCount", { n: roleIds.length })].filter(Boolean).join(" · ")}
      onDone={done}
      steps={[
        {
          size: "l",
          why: ldap && !entry ? t("ldap.link.pickOne") : problemOf,
          body: (
            <>
              {copy && <CopyNote copy={copy} />}
              {people && admin && catalogs[0] && !copy && (
                <div className="acc-seg" role="group" aria-label={t("access.source")}>
                  {([false, true] as const).map((on) => (
                    <button
                      key={String(on)}
                      type="button"
                      className={!!ldap === on ? "on" : ""}
                      aria-pressed={!!ldap === on}
                      onClick={() => {
                        if (on !== !!ldap)
                          put({ ldap: on ? { catalogId: catalogs[0]?.id ?? "", entry: null } : null, touched: true });
                      }}
                    >
                      {t(on ? "ldap.new.fromCatalog" : "ldap.new.local")}
                    </button>
                  ))}
                </div>
              )}
              {ldap && (
                <div style={{ marginBlockStart: 12 }}>
                  <PersonPicker catalogId={ldap.catalogId} entry={entry} onChange={pick} />
                </div>
              )}
              {/* И после ввода: исчезла бы полоса — поля сдвинулись бы под рукой */}
              {value.lost && !ldap && (
                <div className="nt" style={{ marginBlockStart: 12 }}>
                  {t("access.catalogPassword.again")}
                </div>
              )}
              {(!ldap || entry) && (
                <UserFields
                  limits
                  fromCatalog={!!ldap}
                  value={value}
                  onChange={(patch) => put({ ...patch, touched: true })}
                />
              )}
              {ldap && entry && <p className="acc-hint">{t("ldap.new.note")}</p>}
            </>
          ),
        },
        {
          size: "m",
          why:
            !roleIds.length && !viaGroups.length && !rolesVia(joined, today).length
              ? t("access.roles.needOne")
              : past || pastOwn
                ? problem("access.roleTermTitle", "access.datePast")
                : null,
          body: (
            <>
              {viaGroups.length > 0 && (
                <div className="nt">
                  {t("ldap.new.viaGroups", {
                    list: viaGroups.map((id) => `«${roleOf(state, id)?.name ?? id}»`).join(", "),
                  })}
                </div>
              )}
              <RolePicks
                value={roleIds}
                onToggle={(id, on) => put({ roleIds: toggle(roleIds, id, on), touched: true })}
                {...(copy &&
                  terms && {
                    note: ({ id }) => {
                      if (!roleIds.includes(id)) return undefined;
                      const end = roleUntil[id];
                      return end ? t("access.until", { date: date(end) }) : t("access.forever");
                    },
                  })}
              />
              {terms && (
                <TermField
                  label={t("access.rolesUntil")}
                  value={until}
                  error={past && t("access.datePast")}
                  onChange={(v) => put({ until: v })}
                />
              )}
              {copy && terms && <p className="acc-hint">{t("lists.copy.common")}</p>}
              {offered.length > 0 && (
                <GroupPicks
                  groups={offered}
                  value={joined.map((g) => g.id)}
                  onToggle={(id, on) =>
                    put({
                      groupIds: toggle(
                        joined.map((g) => g.id),
                        id,
                        on,
                      ),
                      touched: true,
                    })
                  }
                />
              )}
            </>
          ),
        },
        {
          size: "m",
          body: (
            <>
              <p className="acc-hint">{t("access.toDraftShort")}</p>
              <Summary rows={summary.filter(([, v]) => v)} />
            </>
          ),
        },
      ]}
    />
  );
}
