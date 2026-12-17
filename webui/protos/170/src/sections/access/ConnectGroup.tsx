import { useEffect, useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import type { CatalogEntry } from "../../core/api/gen/contract.schemas";
import { toast } from "../../ui/toasts";
import { useAccess } from "./AccessProvider";
import { nameProblem } from "./checks";
import { knownLogins } from "./logins";
import { isDn, dnName } from "./catalogModes";
import { connectGroup, newGroup, toggle } from "./edits";
import { catalogOf, roleOf, type Catalog } from "./model";
import { isPast } from "./people";
import { RolePicks } from "./RolePicks";
import { useRich } from "./useRich";
import { TermField, useProblem, Wizard, WizardField } from "./Wizard";
import { dropWizard, startWizard, useForm, type Forms } from "./wizardStore";

/** Подключить группу каталога: начать мастер. */
export function startConnect(catalog: Catalog, { dn, name }: Pick<CatalogEntry, "dn" | "name">, byDn = false) {
  const offered = `${catalog.name.split(".")[0]?.toUpperCase() ?? ""}\\${name}`;
  startWizard(
    "connect",
    { step: 0, catalogId: catalog.id, dn, byDn, offered, name: offered, roleIds: [], until: "" },
    (f) => f.catalogId === catalog.id && f.dn === dn,
  );
}

const EMPTY: Forms["connect"] = { step: 0, catalogId: "", dn: "", offered: "", name: "", roleIds: [], until: "" };
/** «Подключить группу каталога»: кто попадёт и какие роли получит. */
export function ConnectGroup() {
  const { state } = useAccess();
  const { value } = useForm("connect", EMPTY);
  const catalog = catalogOf(state, value.catalogId);
  const entry = catalog?.entries.find((e) => e.dn === value.dn) ?? (value.byDn ? entryByDn(value.dn) : undefined);
  return catalog && entry ? <Connect catalog={catalog} entry={entry} /> : <Gone />;
}
/** Группа, которую каталог ещё не возвращал: состав придёт с синхронизацией. */
function entryByDn(dn: string): CatalogEntry | undefined {
  return isDn(dn) ? { dn, name: dnName(dn), kind: /^\s*ou\s*=/i.test(dn) ? "ou" : "group", logins: [] } : undefined;
}
function Gone() {
  const t = useT();
  useEffect(() => {
    dropWizard("connect");
    toast(t("access.wz.entryGone"));
  }, [t]);
  return null;
}

const SHOWN = 10;
function Connect({ catalog, entry }: { catalog: Catalog; entry: CatalogEntry }) {
  const t = useT();
  const rich = useRich();
  const problem = useProblem();
  const { feature } = useSystem();
  const { state, today, change } = useAccess();
  const { value, put } = useForm("connect", EMPTY);
  const { step, name, roleIds, until: asked } = value;
  // Система без сроков назначений (с 0.77.0): срока нет и в запросе
  const until = feature("accessRoleUntil") ? asked : "";
  const [tried, setTried] = useState(false);
  const known = knownLogins(state, catalog.id);
  const all = entry.logins.length;
  const later = !catalog.entries.some((e) => e.dn === entry.dn);
  const have = entry.logins.filter((login) => known(login)).length;
  // Логин в системе у другого человека из этого каталога: в группу он не войдёт
  const taken = entry.logins.filter((login) => known(login) === null).length;
  const made = all - have - taken;
  const named = nameProblem(state.groups, name);
  const why = named === "access.nameTaken" ? "access.groupTaken" : named;
  const past = isPast(until, today);
  const done = () => {
    setTried(true);
    if (past) return;
    const group = newGroup({
      name: name.trim(),
      roleIds,
      rolesUntil: until || null,
      source: {
        catalogId: catalog.id,
        dn: entry.dn,
        kind: entry.kind,
        status: later ? "never" : "ok",
        at: later ? null : new Date().toISOString(),
        message: "",
      },
    });
    if (!change(connectGroup(group, entry.logins, today))) return;
    dropWizard("connect");
    toast(t("access.groupConnected", { name: group.name, n: all - taken, made }));
  };
  return (
    <Wizard
      id="connect"
      title={t("access.connectGroup")}
      at={step}
      onStep={(to) => put({ step: to })}
      sum={t("access.connectSum", { n: all, roles: roleIds.length })}
      onDone={done}
      steps={[
        {
          size: "m",
          why: problem("access.groupName", why),
          body: (
            <>
              <p className="acc-hint">{`${entry.dn} · ${catalog.name}`}</p>
              <WizardField
                label={t("access.groupName")}
                value={name}
                error={why && t(why)}
                onChange={(v) => put({ name: v })}
              />
              <div className="wsec">{t("access.whoJoinsGroup")}</div>
              {later ? (
                <p className="acc-hint">{t("ldap.byDn.later")}</p>
              ) : (
                <p style={{ margin: "0 0 6px" }}>{rich("access.joinCount", { n: all, have, made })}</p>
              )}
              <div className="acc-ulist" hidden={later}>
                {entry.logins.slice(0, SHOWN).map((login) => {
                  const who = known(login);
                  const old = who !== undefined;
                  return (
                    <div key={login} style={{ padding: "5px 0", borderBlockEnd: "1px solid var(--ln)" }}>
                      {`${login} `}
                      <span className={old ? "acc-chip sm" : "acc-chip sm on"}>
                        {t(who === null ? "ldap.connect.taken" : old ? "access.existsLower" : "access.newLower")}
                      </span>
                    </div>
                  );
                })}
                {all > SHOWN && <p className="sub">{t("access.more", { n: all - SHOWN })}</p>}
              </div>
              {taken > 0 && <p className="sub">{t("ldap.connect.takenNote", { n: taken })}</p>}
              {made > 0 && (
                <p className="acc-hint" style={{ marginBlockStart: 6 }}>
                  {t("access.madeHint")}
                </p>
              )}
            </>
          ),
        },
        {
          size: "m",
          body: (
            <>
              <RolePicks value={roleIds} onToggle={(id, on) => put({ roleIds: toggle(roleIds, id, on) })} />
              <div style={{ marginBlockStart: 8 }}>
                {roleIds.some((id) => roleOf(state, id)?.global.unr) && (
                  <div className="nt err">{t("access.warn.roleMakesAdmins")}</div>
                )}
                {!roleIds.length && <div className="nt">{t("access.warn.noRolesPicked")}</div>}
              </div>
              {feature("accessRoleUntil") && (
                <TermField
                  label={t("access.rolesUntil")}
                  value={until}
                  error={tried && past && t("access.datePast")}
                  onChange={(v) => put({ until: v })}
                />
              )}
            </>
          ),
        },
      ]}
    />
  );
}
