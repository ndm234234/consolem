import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import { PasswordInput } from "../../form/PasswordInput";
import { Icon } from "../../ui/Icon";
import { toast } from "../../ui/toasts";
import { useAccess } from "./AccessProvider";
import { CatalogActions, useGuarded } from "./CatalogActions";
import { CatalogGroups } from "./CatalogGroups";
import { portAfterSsl, portOf } from "./catalogPort";
import { modeOf } from "./catalogModes";
import { NewUserRoles, SearchFields } from "./CatalogSearch";
import { TestLine } from "./CatalogTest";
import { nameProblem } from "./checks";
import { EditField, Labeled, SwitchLine, TextField } from "./Controls";
import { patchCatalog, setCatalogPassword, toggle } from "./edits";
import { catalogOf, equal, type Catalog } from "./model";
import { Card, Page } from "./Page";
import { useGo } from "./useGo";
import { nextRun, useScheduleText, useWeekday } from "./useSchedule";
import { useAccessReference, useLabel, useMoment } from "./useWords";

const TABS = ["connection", "schedule", "groups"] as const;

export function CatalogPage({ catalog }: { catalog: Catalog }) {
  const t = useT();
  const go = useGo();
  const { state, server } = useAccess();
  const at = useNav((s) => s.place.tab);
  const tab = TABS.find((x) => x === at) ?? "groups";
  const guarded = useGuarded(catalog);
  const count = state.groups.filter((g) => g.source?.catalogId === catalog.id).length;
  return (
    <Page
      crumbs={[
        ["", t("rail.access")],
        ["ugroups", t("access.groups")],
        ["cats", t("access.catalogs")],
      ]}
      icon={<Icon name="book-user" size={22} />}
      title={
        <>
          {t("access.catalogTitle", { name: catalog.name })}{" "}
          {!equal(catalog, catalogOf(server, catalog.id)) && (
            <span className="acc-own">{t("access.catalogEdited")}</span>
          )}
        </>
      }
      sub={t("access.catalogSub", { host: `${catalog.host}:${catalog.port}`, n: count })}
      actions={<CatalogActions catalog={catalog} />}
      tab={tab}
      onTab={(id) => go(`cat:${catalog.id}`, id, false)}
      tabs={TABS.map((id) => ({
        id,
        label: (
          <>
            {t(`access.catalogTab.${id}`)} {id === "groups" && <span className="acc-tabcnt">{count}</span>}
          </>
        ),
      }))}
    >
      {guarded && <div className="nt">{t("ldap.guarded")}</div>}
      {tab === "connection" && <Connection catalog={catalog} />}
      {tab === "schedule" && <Schedule catalog={catalog} />}
      {tab === "groups" && <CatalogGroups catalog={catalog} />}
    </Page>
  );
}

/** Новый пароль учётной записи каталога. Прежний консоль не знает: говорит только, задан ли он. */
function Password({ catalog, locked }: { catalog: Catalog; locked: boolean }) {
  const t = useT();
  const { server, change, admin } = useAccess();
  const { password = "", hasPassword = false } = catalog;
  const saved = catalogOf(server, catalog.id);
  // Пароль остаётся прежним и у другого сервера, и у другой учётной записи: об этом говорим
  const moved = !!saved && (saved.host !== catalog.host || saved.bindDn !== catalog.bindDn);
  const kept = moved ? "access.catalogPassword.kept" : "access.catalogPassword.set";
  const stored = password ? "access.password.pending" : hasPassword ? kept : "access.catalogPassword.none";
  // Пакет с паролем каталога не от администратора сервер отклоняет целиком
  const note = locked || admin ? stored : "access.catalogPassword.adminOnly";
  return (
    <Labeled label={t("access.password.label")}>
      {(id) => (
        <>
          <PasswordInput
            id={id}
            value={password}
            placeholder={hasPassword ? "****" : ""}
            disabled={locked || !admin}
            onChange={(v) => change(setCatalogPassword(catalog.id, v))}
          />
          <small className="acc-cmt">{t(note)}</small>
        </>
      )}
    </Labeled>
  );
}

function Connection({ catalog }: { catalog: Catalog }) {
  const t = useT();
  const { can, feature } = useSystem();
  const { state, server, change } = useAccess();
  const locked = useGuarded(catalog) || !can("applyAccess");
  const others = state.catalogs.filter((c) => c.id !== catalog.id);
  const badName = (name: string) => {
    const why = nameProblem(others, name);
    return why === "access.nameTaken" ? "access.catalogTaken" : why;
  };
  const patch = (fields: Partial<Catalog>) => change(patchCatalog(catalog.id, () => fields));
  const turnSsl = (ssl: boolean) => {
    const port = portAfterSsl(catalog.port, ssl);
    if (change(patchCatalog(catalog.id, () => ({ ssl, port }))) && port !== catalog.port)
      toast(t("access.portSwitched", { port: String(port) }));
  };
  const field = (key: "host" | "bindDn" | "baseDn", label: string) => (
    <TextField label={label} value={catalog[key]} disabled={locked} onChange={(v) => patch({ [key]: v })} />
  );
  const { filter, loginAttr, nameAttr, groupFilter = "", dnAttr = "" } = catalog;
  const searchMode = modeOf(catalog);
  return (
    <>
      <Card title={t("access.catalogTab.connection")}>
        <div className="g acc-g3">
          <EditField
            label={t("access.title")}
            value={catalog.name}
            check={badName}
            disabled={locked}
            onChange={(name) => patch({ name })}
          />
          {field("host", t("access.server"))}
          <EditField
            type="number"
            min={1}
            max={65535}
            label={t("access.port")}
            value={String(catalog.port)}
            check={() => null}
            disabled={locked}
            onChange={(v) => change(patchCatalog(catalog.id, (c) => ({ port: portOf(v, c.ssl) })))}
          />
          <div>
            <label>{"SSL"}</label>
            <SwitchLine on={catalog.ssl} label="SSL" style={{ padding: "6px 0" }} disabled={locked} onChange={turnSsl}>
              {t(catalog.ssl ? "access.enabled" : "access.disabled")}
            </SwitchLine>
          </div>
          {field("bindDn", t("access.bindDn"))}
          {feature("accessCatalogPassword") && <Password catalog={catalog} locked={locked} />}
          {field("baseDn", "Base DN")}
        </div>
        <TestLine form={catalog} saved={catalogOf(server, catalog.id)} />
      </Card>
      <Card title={t("ldap.search")}>
        <SearchFields
          value={{ searchMode, filter, groupFilter, loginAttr, nameAttr, dnAttr }}
          disabled={locked}
          onChange={patch}
        />
        <SwitchLine
          style={{ marginBlockStart: 12 }}
          on={catalog.importOthers}
          label={t("access.importOthers")}
          note={t("access.importOthersNote")}
          disabled={locked}
          onChange={(importOthers) => patch({ importOthers })}
        />
      </Card>
      {feature("accessCatalogSearch") && (
        <Card title={t("ldap.newUsers")}>
          <NewUserRoles
            mode={searchMode}
            value={catalog.rolesForNewUsers ?? []}
            disabled={locked}
            onChange={(rolesForNewUsers) => patch({ rolesForNewUsers })}
          />
        </Card>
      )}
    </>
  );
}

const WEEK = [1, 2, 3, 4, 5, 6, 7];
const USUAL = [1, 3, 5];
function Schedule({ catalog }: { catalog: Catalog }) {
  const t = useT();
  const weekday = useWeekday();
  const text = useScheduleText();
  const label = useLabel();
  const { can } = useSystem();
  const { syncTimezones } = useAccessReference();
  const { server, change } = useAccess();
  const moment = useMoment();
  const locked = useGuarded(catalog) || !can("applyAccess");
  const { schedule } = catalog;
  // Когда следующий запуск по новому расписанию, сервер скажет после «Применить»: пока — по часам
  const saved = equal(catalogOf(server, catalog.id)?.schedule, schedule);
  const next = saved ? catalog.nextSyncAt : nextRun(schedule, new Date());
  const patch = (fields: Partial<Catalog["schedule"]>) =>
    change(patchCatalog(catalog.id, (c) => ({ schedule: { ...c.schedule, ...fields } })));
  const { days } = schedule;
  const zones = [...new Set([...syncTimezones, schedule.tz])];
  return (
    <Card title={t("access.schedule")}>
      <div className="g acc-g3">
        <Labeled label={t("access.howOften")}>
          {(id) => (
            <select
              id={id}
              value={schedule.every}
              disabled={locked}
              onChange={(e) => {
                const every = e.target.value === "week" ? "week" : "day";
                patch({ every, ...(every === "week" && days.length === WEEK.length && { days: USUAL }) });
              }}
            >
              <option value="day">{t("access.daily")}</option>
              <option value="week">{t("access.weekly")}</option>
            </select>
          )}
        </Labeled>
        <TextField
          type="time"
          label={t("access.time")}
          value={schedule.at}
          disabled={locked}
          onChange={(at) => at && patch({ at })}
        />
        <Labeled label={t("access.timezone")}>
          {(id) => (
            <select id={id} value={schedule.tz} disabled={locked} onChange={(e) => patch({ tz: e.target.value })}>
              {zones.map((z) => (
                <option key={z} value={z}>
                  {label("zone", z)}
                </option>
              ))}
            </select>
          )}
        </Labeled>
      </div>
      {schedule.every === "week" && (
        <div className="acc-wz-f">
          <label>{t("access.weekdays")}</label>
          <div className="acc-chips" role="group" aria-label={t("access.weekdays")}>
            {WEEK.map((d) => (
              <label key={d} className={days.includes(d) ? "acc-chip pick on" : "acc-chip pick"}>
                <input
                  type="checkbox"
                  checked={days.includes(d)}
                  disabled={locked}
                  onChange={(e) => {
                    const next = toggle(days.map(String), String(d), e.target.checked).map(Number).sort();
                    if (next.length) patch({ days: next });
                    else toast(t("access.pickDay"));
                  }}
                />{" "}
                {weekday(d)}
              </label>
            ))}
          </div>
        </div>
      )}
      <div className="nt" style={{ margin: "12px 0 0" }}>
        {t("access.syncRuns", { when: text(schedule) })}
        {next && ` ${t("access.syncNext", { when: moment(next) })}`}
      </div>
    </Card>
  );
}
