import { useT } from "../../core/i18n/I18n";
import { toast } from "../../ui/toasts";
import { useAccess } from "./AccessProvider";
import { portOf } from "./CatalogPage";
import { nameProblem } from "./checks";
import { SwitchLine } from "./Controls";
import { addCatalog } from "./edits";
import type { Catalog } from "./model";
import { useGo } from "./useGo";
import { Summary, useProblem, Wizard, WizardField } from "./Wizard";
import { dropWizard, useForm } from "./wizardStore";
import { useAccessReference } from "./useWords";
import { uuid } from "../../core/uuid";

const EMPTY = { step: 0, name: "", host: "", port: "636", ssl: true, bindDn: "", baseDn: "" };

export function CatalogWizard() {
  const t = useT();
  const go = useGo();
  const problem = useProblem();
  const { state, change } = useAccess();
  const { syncTimezones } = useAccessReference();
  const { value, put } = useForm("catalog", EMPTY);
  const { step, ssl, ...text } = value;
  const named = nameProblem(state.catalogs, text.name);
  const empty = (key: keyof typeof text) => (text[key].trim() ? null : "access.fillIn");
  const bad = {
    name: named === "access.nameTaken" ? "access.catalogTaken" : named,
    host: empty("host"),
    port: null,
    bindDn: empty("bindDn"),
    baseDn: empty("baseDn"),
  } as const;
  const address = `${text.host.trim()}:${portOf(text.port)}`;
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
  const done = () => {
    const catalog: Catalog = {
      id: uuid(),
      name: text.name.trim(),
      host: text.host.trim(),
      port: portOf(text.port),
      ssl,
      bindDn: text.bindDn.trim(),
      hasPassword: false,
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
                <SwitchLine on={ssl} label="SSL" onChange={(on) => put({ ssl: on })} />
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
