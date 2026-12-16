import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { PasswordInput } from "../../form/PasswordInput";
import { toast } from "../../ui/toasts";
import { useAccess } from "./AccessProvider";
import { portAfterSsl, portOf } from "./catalogPort";
import { nameProblem } from "./checks";
import { Labeled, SwitchLine } from "./Controls";
import { addCatalog } from "./edits";
import type { Catalog } from "./model";
import { useGo } from "./useGo";
import { Summary, useProblem, Wizard, WizardField } from "./Wizard";
import { dropWizard, useForm } from "./wizardStore";
import { useAccessReference } from "./useWords";
import { uuid } from "../../core/uuid";

const EMPTY = {
  step: 0,
  name: "",
  host: "",
  port: "636",
  ssl: true,
  bindDn: "",
  password: "",
  typed: false,
  baseDn: "",
};

export function CatalogWizard() {
  const t = useT();
  const go = useGo();
  const problem = useProblem();
  const { state, change, admin } = useAccess();
  const withPassword = useSystem().feature("accessCatalogPassword");
  const { syncTimezones } = useAccessReference();
  const { value, put } = useForm("catalog", EMPTY);
  const { step, ssl, password, typed, ...text } = value;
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
  const address = `${text.host.trim()}:${portOf(text.port, ssl)}`;
  const field = (key: keyof typeof text, label: string) => (
    <WizardField
      key={key}
      label={label}
      value={text[key]}
      error={bad[key] && t(bad[key])}
      type={key === "port" ? "number" : "text"}
      onChange={(v) => put({ [key]: v })}
    />
  );
  const turnSsl = (on: boolean) => {
    const was = portOf(text.port, ssl);
    const port = String(portAfterSsl(was, on));
    put({ ssl: on, port });
    if (port !== String(was)) toast(t("access.portSwitched", { port }));
  };
  const done = () => {
    const catalog: Catalog = {
      id: uuid(),
      name: text.name.trim(),
      host: text.host.trim(),
      port: portOf(text.port, ssl),
      ssl,
      bindDn: text.bindDn.trim(),
      hasPassword: false,
      ...(withPassword && password && { password }),
      baseDn: text.baseDn.trim(),
      filter: "(objectClass=user)",
      loginAttr: "sAMAccountName",
      nameAttr: "displayName",
      importOthers: false,
      schedule: { every: "day", at: "03:00", days: [1, 2, 3, 4, 5, 6, 7], tz: syncTimezones[0] ?? "UTC" },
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
  return (
    <Wizard
      id="catalog"
      title={t("access.addCatalog")}
      at={step}
      onStep={(to) => put({ step: to })}
      sum={[text.name.trim(), text.host.trim() && address].filter(Boolean).join(" · ")}
      onDone={done}
      steps={[
        {
          size: "m",
          why: problem("access.title", bad.name) ?? problem("access.server", bad.host),
          body: (
            <>
              {field("name", t("access.title"))}
              {field("host", t("access.server"))}
              {field("port", t("access.port"))}
              <div className="acc-wz-f">
                <SwitchLine on={ssl} label="SSL" onChange={turnSsl} />
              </div>
            </>
          ),
        },
        {
          size: "m",
          why: problem("access.bindAccount", bad.bindDn) ?? problem("access.baseDn", bad.baseDn),
          body: (
            <>
              {field("bindDn", t("access.bindDn"))}
              {withPassword && (
                <div className="acc-wz-f">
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
            </>
          ),
        },
        {
          size: "m",
          body: (
            <>
              <p className="acc-hint">{t("access.catalogLater")}</p>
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
                ]}
              />
            </>
          ),
        },
      ]}
    />
  );
}
