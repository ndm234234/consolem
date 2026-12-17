import { uuid } from "../../core/uuid";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { PasswordInput } from "../../form/PasswordInput";
import { toast } from "../../ui/toasts";
import { useAccess } from "./AccessProvider";
import { portAfterSsl, portOf } from "./catalogPort";
import { isStrong, modeOf, TEMPLATE_NAMES, TEMPLATES, templateOf } from "./catalogModes";
import { NewUserRoles, SearchFields } from "./CatalogSearch";
import { TestLine } from "./CatalogTest";
import { nameProblem } from "./checks";
import { Labeled, SwitchLine } from "./Controls";
import { addCatalog } from "./edits";
import { roleOf, type AccessState, type Catalog } from "./model";
import { freeName } from "./roleName";
import { useGo } from "./useGo";
import { useScheduleText } from "./useSchedule";
import { Summary, useProblem, Wizard, WizardField } from "./Wizard";
import { dropWizard, startWizard, useForm, type Forms } from "./wizardStore";
import { useAccessReference } from "./useWords";

type T = ReturnType<typeof useT>;
type Form = Forms["catalog"];
const EMPTY: Form = {
  step: 0,
  name: "",
  host: "",
  port: "636",
  ssl: true,
  bindDn: "",
  password: "",
  typed: false,
  baseDn: "",
  search: { searchMode: "groups", ...TEMPLATES.ad },
  roleIds: [],
  importOthers: false,
  schedule: null,
  copyOf: "",
  copyName: "",
  touched: false,
};
const offered = (catalogs: readonly Catalog[], t: T) => freeName(catalogs, (n) => t("ldap.name", { n }));

/** Новый каталог: обычные значения и первое свободное имя. Начатый — продолжить. */
export function startCatalog(catalogs: readonly Catalog[], t: T) {
  startWizard("catalog", { ...EMPTY, name: offered(catalogs, t) }, (f) => !f.copyOf);
}
/** Копия: всё, кроме пароля — консоль его не знает — и подключённых групп. */
export function startCopy(of: Catalog, state: AccessState, admin: boolean, t: T) {
  const { host, port, ssl, bindDn, baseDn, filter, loginAttr, nameAttr, groupFilter, dnAttr } = of;
  const roleIds = (of.rolesForNewUsers ?? []).filter((id) => {
    const role = roleOf(state, id);
    // Роль с правами администратора даёт новым пользователям только администратор
    return role && (admin || !isStrong(role));
  });
  startWizard(
    "catalog",
    {
      ...EMPTY,
      name: offered(state.catalogs, t),
      host,
      port: String(port),
      ssl,
      bindDn,
      baseDn,
      search: {
        searchMode: modeOf(of),
        filter,
        loginAttr,
        nameAttr,
        groupFilter: groupFilter ?? "",
        dnAttr: dnAttr ?? "",
      },
      roleIds,
      importOthers: of.importOthers,
      schedule: of.schedule,
      copyOf: of.id,
      copyName: of.name,
    },
    (f) => f.copyOf === of.id,
  );
}

export function CatalogWizard() {
  const t = useT();
  const go = useGo();
  const problem = useProblem();
  const when = useScheduleText();
  const { state, change, admin } = useAccess();
  const { feature } = useSystem();
  const withPassword = feature("accessCatalogPassword");
  const withSearch = feature("accessCatalogSearch");
  const { syncTimezones } = useAccessReference();
  const { value, put: putRaw } = useForm("catalog", EMPTY);
  const put = (patch: Partial<Form>) => putRaw({ ...patch, touched: true });
  const { step, ssl, password, typed, search, roleIds, copyName } = value;
  const text = { name: value.name, host: value.host, port: value.port, bindDn: value.bindDn, baseDn: value.baseDn };
  const schedule = value.schedule ?? {
    every: "day" as const,
    at: "03:00",
    days: [1, 2, 3, 4, 5, 6, 7],
    tz: syncTimezones[0] ?? "UTC",
  };
  // Окно свернули или страницу перезагрузили: пароль консоль не хранит и просит ввести снова
  const lost = admin && typed && !password;
  const named = nameProblem(state.catalogs, text.name);
  const empty = (key: keyof typeof text) => (text[key].trim() ? null : "access.fillIn");
  const bad = {
    name: named === "access.nameTaken" ? "access.catalogTaken" : named,
    host: empty("host"),
    port: null,
    bindDn: empty("bindDn"),
    baseDn: empty("baseDn"),
  } as const;
  const port = portOf(text.port, ssl);
  const address = `${text.host.trim()}:${String(port)}`;
  const form = { host: text.host, port, ssl, bindDn: text.bindDn, baseDn: text.baseDn, password };
  const field = (key: keyof typeof text, label: string) => (
    <WizardField
      plain
      label={label}
      value={text[key]}
      error={bad[key] && t(bad[key])}
      type={key === "port" ? "number" : "text"}
      onChange={(v) => put({ [key]: v })}
    />
  );
  const turnSsl = (on: boolean) => {
    const was = portOf(text.port, ssl);
    const next = String(portAfterSsl(was, on));
    put({ ssl: on, port: next });
    if (next !== String(was)) toast(t("access.portSwitched", { port: next }));
  };
  const done = () => {
    const { searchMode, groupFilter, dnAttr, ...old } = search;
    const catalog: Catalog = {
      id: uuid(),
      name: text.name.trim(),
      host: text.host.trim(),
      port,
      ssl,
      bindDn: text.bindDn.trim(),
      hasPassword: false,
      ...(withPassword && password && { password }),
      baseDn: text.baseDn.trim(),
      ...old,
      ...(withSearch && { searchMode, groupFilter, dnAttr, rolesForNewUsers: roleIds }),
      importOthers: value.importOthers,
      schedule,
      status: "never",
      lastSyncAt: null,
      nextSyncAt: null,
      durationSec: 0,
      message: "",
      entries: [],
    };
    if (!change(addCatalog(catalog))) return;
    dropWizard("catalog");
    toast(t("access.catalogAdded", { name: catalog.name }));
    go(`cat:${catalog.id}`, "groups");
  };
  const template = templateOf(search.dnAttr);
  const roles = roleIds.map((id) => roleOf(state, id)?.name ?? id).join(", ");
  return (
    <Wizard
      id="catalog"
      title={copyName ? t("ldap.copyTitle", { name: copyName }) : t("access.addCatalog")}
      at={step}
      onStep={(to) => putRaw({ step: to })}
      sum={[text.name.trim(), text.host.trim() && address].filter(Boolean).join(" · ")}
      onDone={done}
      steps={[
        {
          size: "m",
          why:
            problem("access.title", bad.name) ??
            problem("access.server", bad.host) ??
            problem("access.bindAccount", bad.bindDn) ??
            problem("access.baseDn", bad.baseDn),
          body: (
            <>
              {copyName && <div className="nt">{t("ldap.copyNote")}</div>}
              <div className="g">
                {field("name", t("access.title"))}
                {field("host", t("access.server"))}
                {field("port", t("access.port"))}
                <div>
                  <label>{"SSL"}</label>
                  <SwitchLine on={ssl} label="SSL" style={{ padding: "6px 0" }} onChange={turnSsl}>
                    {t(ssl ? "access.enabled" : "access.disabled")}
                  </SwitchLine>
                </div>
                {field("bindDn", t("access.bindDn"))}
                {withPassword && (
                  <div>
                    <Labeled label={t("access.password.label")}>
                      {(id) => (
                        <PasswordInput
                          id={id}
                          value={password}
                          placeholder=""
                          disabled={!admin}
                          onChange={(v) => put({ password: v, typed: !!v })}
                        />
                      )}
                    </Labeled>
                    {!admin && <p className="acc-hint">{t("access.catalogPassword.adminOnly")}</p>}
                    {lost && <p className="acc-hint">{t("access.catalogPassword.again")}</p>}
                  </div>
                )}
                {field("baseDn", t("access.baseDn"))}
              </div>
              <TestLine form={form} />
            </>
          ),
        },
        {
          size: "m",
          body: (
            <>
              <SearchFields value={search} onChange={(patch) => put({ search: { ...search, ...patch } })} />
              {withSearch && (
                <>
                  <div className="wsec">{t("ldap.newUsers")}</div>
                  <NewUserRoles mode={search.searchMode} value={roleIds} onChange={(ids) => put({ roleIds: ids })} />
                </>
              )}
            </>
          ),
        },
        {
          size: "m",
          body: (
            <>
              <p className="acc-hint">
                {schedule.enabled === false
                  ? t("ldap.auto.offLater")
                  : t(withSearch && search.searchMode !== "groups" ? "ldap.laterUsers" : "ldap.later", {
                      when: when(schedule),
                    })}
              </p>
              <Summary
                rows={[
                  [t("access.title"), text.name.trim()],
                  [t("access.server"), address + (ssl ? " · SSL" : "")],
                  [t("access.bindDn"), text.bindDn.trim()],
                  ...(withPassword
                    ? [
                        [
                          t("access.password.label"),
                          t(
                            password
                              ? "access.catalogPassword.given"
                              : lost
                                ? "access.catalogPassword.again"
                                : "access.catalogPassword.none",
                          ),
                        ] as const,
                      ]
                    : []),
                  [t("access.baseDn"), text.baseDn.trim()],
                  ...(withSearch
                    ? [
                        [t("ldap.mode"), t(`ldap.mode.${search.searchMode}`)] as const,
                        [t("ldap.template"), template ? TEMPLATE_NAMES[template] : t("ldap.template.own")] as const,
                      ]
                    : []),
                  ...(withSearch && search.searchMode !== "groups"
                    ? [[t("ldap.newUsers"), roles || t("common.no")] as const]
                    : []),
                ]}
              />
            </>
          ),
        },
      ]}
    />
  );
}
