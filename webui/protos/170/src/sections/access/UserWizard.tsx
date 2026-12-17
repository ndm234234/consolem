import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { toast } from "../../ui/toasts";
import { useAccess } from "./AccessProvider";
import { againProblem, emailProblem, passwordProblem } from "./checks";
import { SwitchLine } from "./Controls";
import { addUser, newUser, toggle } from "./edits";
import { LoginHints } from "./LoginHints";
import { roleOf, type User } from "./model";
import { NEW_USER, type NewUserForm } from "./newUserForm";
import { isPast } from "./people";
import { MustChange, PasswordField } from "./Password";
import { RolePicks } from "./RolePicks";
import { MAX_SESSIONS, sessionCount } from "./sessions";
import { useGo } from "./useGo";
import { useLoginProblem } from "./useLoginRules";
import { useAccessReference, useDate } from "./useWords";
import { Summary, TermField, useProblem, Wizard, WizardField } from "./Wizard";
import { dropWizard, useForm } from "./wizardStore";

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
function useUserErrors(f: NewUserForm) {
  const { passwordPolicy } = useAccessReference();
  const loginProblem = useLoginProblem();
  const { today } = useAccess();
  return {
    login: loginProblem(f.login),
    email: emailProblem(f.email),
    password: passwordProblem(passwordPolicy, f.password, f.login),
    again: againProblem(f.password, f.again),
    expires: isPast(f.expires, today) ? ("access.datePast" as const) : null,
  };
}
/** Что мешает создать пользователя. */
export function useUserProblem(f: NewUserForm): string | null {
  const t = useT();
  const problem = useProblem();
  const bad = useUserErrors(f);
  const login =
    bad.login &&
    t("access.fieldProblem", {
      field: t("access.login"),
      why: bad.login.charAt(0).toLowerCase() + bad.login.slice(1),
    });
  return (
    login ??
    problem("access.email", bad.email) ??
    problem("access.password.label", bad.password) ??
    problem("access.password.again", bad.again) ??
    problem("access.accountTermTitle", bad.expires)
  );
}

interface FieldsProps {
  value: NewUserForm;
  /** Спросить лимиты подключений */
  limits?: boolean;
  onChange: (patch: Partial<NewUserForm>) => void;
}
export function UserFields({ value, limits = false, onChange }: FieldsProps) {
  const t = useT();
  const { feature } = useSystem();
  const bad = useUserErrors(value);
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
            label={t("access.login")}
            value={value.login}
            error={bad.login}
            onChange={(login) => onChange({ login })}
          />
          <LoginHints login={value.login.trim()} />
        </div>
        <WizardField plain label={t("access.name")} value={value.name} onChange={(name) => onChange({ name })} />
        <WizardField
          plain
          label={t("access.email")}
          value={value.email}
          error={bad.email && t(bad.email)}
          onChange={(email) => onChange({ email })}
        />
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
      <PasswordField
        login={value.login}
        value={value.password}
        again={value.again}
        error={bad.password && t(bad.password)}
        onChange={onChange}
      />
      <MustChange on={value.mustChange} ready={!!value.password} onChange={(mustChange) => onChange({ mustChange })} />
    </>
  );
}

const EMPTY = { ...NEW_USER, step: 0, touched: false, roleIds: [] as string[], until: "" };
/** «Новый пользователь»: учётная запись → роли → проверка. */
export function UserWizard() {
  const t = useT();
  const go = useGo();
  const date = useDate();
  const problem = useProblem();
  const { feature } = useSystem();
  const { state, today, change } = useAccess();
  const { value, put } = useForm("user", EMPTY);
  const { step, roleIds, until: asked } = value;
  // Система без сроков назначений (с 0.77.0): срока нет и в запросе
  const until = feature("accessRoleUntil") ? asked : "";
  const names = roleIds.map((id) => roleOf(state, id)?.name).join(", ");
  const past = isPast(until, today);
  const done = () => {
    const roleUntil = until ? Object.fromEntries(roleIds.map((id) => [id, until])) : {};
    const user = userOfForm(value, today, { roleIds, roleUntil });
    if (!change(addUser(user))) return;
    dropWizard("user");
    toast(t("access.userAdded", { login: user.login }));
    go(`user:${user.id}`, "account");
  };
  const summary: [string, string][] = [
    [t("access.login"), value.login.trim()],
    [t("access.name"), value.name.trim()],
    [t("access.email"), value.email.trim()],
    [t("access.state"), t(value.enabled ? "access.enabled" : "access.disabled")],
    [t("access.accountUntil"), value.expires && date(value.expires)],
    [t("access.password.label"), value.mustChange ? t("access.password.mustChangeOn") : ""],
    [t("access.roles"), (names || t("access.none")) + (until ? ` · ${t("access.until", { date: date(until) })}` : "")],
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
          why: useUserProblem(value),
          body: <UserFields limits value={value} onChange={(patch) => put({ ...patch, touched: true })} />,
        },
        {
          size: "m",
          why: !roleIds.length
            ? t("access.roles.needOne")
            : past
              ? problem("access.roleTermTitle", "access.datePast")
              : null,
          body: (
            <>
              <RolePicks
                value={roleIds}
                onToggle={(id, on) => put({ roleIds: toggle(roleIds, id, on), touched: true })}
              />
              {feature("accessRoleUntil") && (
                <TermField
                  label={t("access.rolesUntil")}
                  value={until}
                  error={past && t("access.datePast")}
                  onChange={(v) => put({ until: v })}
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
