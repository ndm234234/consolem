import { queryOptions, useQuery } from "@tanstack/react-query";
import { useId } from "react";
import { listAccessUsers, listUnits } from "../../core/api/gen/contract";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { allPages } from "../../core/units/queries";
import { Chips } from "../../form/Chips";
import { asFields } from "../../form/schema";
import type { EditProps } from "./editor/ConfigTab";
import { Card } from "./parts";
import { useRoles } from "./queries";
import { isScenario } from "./model";
import { Runners } from "./Runners";
import { useStamps } from "./stamps";

/** Серверы, на которых может работать правило. */
export const ruleServersQuery = queryOptions({
  queryKey: ["units", "rules", "servers"],
  queryFn: async () => {
    const all = await allPages((page) => listUnits({ implements: "vms.server/1", limit: 1000, ...page }));
    return all
      .filter((s) => s.properties["allocated"] !== false)
      .map(({ uid, name, domainId }) => ({ uid, name, domainId }));
  },
});

/** Вкладка «Паспорт»: чьё правило, зачем и где работает. */
export function PassportTab({ content: c, rule, error, onChange }: EditProps) {
  const t = useT();
  const id = useId();
  const { can, kinds, ruleField } = useSystem();
  const { stamp } = useStamps();
  const roles = useRoles();
  const users = useQuery({
    queryKey: ["access", "logins"],
    enabled: can("listAccessUsers"),
    queryFn: async () => (await listAccessUsers()).items.map((u) => u.login),
  }).data;
  const servers = useQuery(ruleServersQuery).data;
  const owners = [...new Set([...(users ?? []), c.owner].filter(Boolean))];
  const labels = [...kinds.values()]
    .filter((k) => k.implements?.includes("vms.server/1"))
    .flatMap((k) => asFields(k.schema).properties?.["labels"]?.items?.examples ?? [])
    .map(String);
  const known = servers?.some((s) => s.uid === c.serverId) ?? false;
  return (
    <Card title={t("rules.pass")} error={error?.place === "passport" ? error.text : undefined}>
      <div className="g">
        <div>
          <label htmlFor={`${id}o`}>{t("rules.f.owner")}</label>
          <select id={`${id}o`} value={c.owner} onChange={(e) => onChange({ ...c, owner: e.target.value })}>
            {!c.owner && <option value="">—</option>}
            {owners.map((login) => (
              <option key={login}>{login}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`${id}p`}>{t("rules.f.purpose")}</label>
          <input
            id={`${id}p`}
            type="text"
            value={c.purpose}
            placeholder={t("rules.pass.purposeHint")}
            onChange={(e) => onChange({ ...c, purpose: e.target.value })}
          />
        </div>
        <div>
          <label htmlFor={`${id}s`}>{t("rules.c.server")}</label>
          <select
            id={`${id}s`}
            value={c.serverId ?? ""}
            onChange={(e) => onChange({ ...c, serverId: e.target.value || null })}
          >
            {!known && <option value={c.serverId ?? ""}>{c.serverId ?? "—"}</option>}
            {servers?.map((s) => (
              <option key={s.uid} value={s.uid}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
        {ruleField("runAsRoleId") && (
          <div>
            <label htmlFor={`${id}r`}>{t("rules.f.role")}</label>
            <select
              id={`${id}r`}
              value={c.runAsRoleId ?? ""}
              onChange={(e) => onChange({ ...c, runAsRoleId: e.target.value || null })}
            >
              <option value="">{t("rules.roleSystem")}</option>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>
        )}
        {ruleField("labels") && (
          <div>
            <label>{t("rules.f.labels")}</label>
            <Chips
              label={t("rules.f.labels")}
              options={[...new Set(labels)].map((x) => ({ id: x, label: x }))}
              value={c.labels ?? []}
              onChange={(next) => onChange({ ...c, labels: next })}
            />
          </div>
        )}
        {rule && (
          <>
            <div>
              <label htmlFor={`${id}c`}>{t("rules.pass.created")}</label>
              <input
                id={`${id}c`}
                type="text"
                readOnly
                disabled
                value={`${rule.createdBy}, ${stamp(rule.createdAt)}`}
              />
            </div>
            <div>
              <label htmlFor={`${id}m`}>{t("rules.pass.changed")}</label>
              <input
                id={`${id}m`}
                type="text"
                readOnly
                disabled
                value={`${rule.changedBy}, ${stamp(rule.changedAt)}`}
              />
            </div>
          </>
        )}
      </div>
      {/* Сценарий запускает задача: права на ручной запуск правила на него не действуют */}
      {rule && !isScenario(rule) && <Runners ruleId={rule.id} />}
      <p className="sub">{t("rules.pass.roleHint")}</p>
    </Card>
  );
}
