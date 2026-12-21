import { useQuery } from "@tanstack/react-query";
import { useId } from "react";
import { listAccessUsers } from "../../core/api/gen/contract";
import { useDomains } from "../../core/domain/domain";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Chips } from "../../form/Chips";
import { asFields } from "../../form/schema";
import { ruleDomains } from "./check/domains";
import type { EditProps } from "./editor/ConfigTab";
import { Card } from "./parts";
import { useRoles } from "./queries";
import { isScenario, targetsOf } from "./model";
import { Runners } from "./Runners";
import { ruleServersQuery, serverIn } from "./homeServer";
import { useStamps } from "./stamps";
import type { RuleWords } from "./words";

/** Вкладка «Общие»: чьё правило, зачем и где работает. */
export function PassportTab({ content: c, rule, words, error, onChange }: EditProps & { words: RuleWords }) {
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
  // Сервер в правиле значит его домен: из серверов домена годится любой
  const domains = useDomains().data ?? [];
  const choices = domains.filter((d) => servers?.some((s) => s.domainId === d.uid));
  const domain = servers?.find((s) => s.uid === c.serverId)?.domainId;
  const own = choices.find((d) => d.uid === domain);
  const targets = ruleDomains(c, words.units);
  const [target = ""] = targets;
  const known = !targetsOf(c).some((x) => x?.include.some((i) => words.missing.has(i.uid)));
  const foreign = known && !!domain && targets.size === 1 && target !== domain;
  // В домене объектов правилу работать не на чем: домен сервер назначит сам
  const homeless = foreign && !choices.some((d) => d.uid === target);
  const byTargets = !c.serverId || rule?.serverId === null || homeless;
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
        {(choices.length > 1 || foreign) && (
          <div>
            <label htmlFor={`${id}s`}>{t("rules.c.domain")}</label>
            <select
              id={`${id}s`}
              value={own?.uid ?? (c.serverId ? "?" : "")}
              aria-invalid={foreign}
              aria-describedby={`${id}w`}
              onChange={(e) => onChange({ ...c, serverId: serverIn(e.target.value, servers, rule?.serverId) })}
            >
              {byTargets && <option value="">{t("rules.pass.byTargets")}</option>}
              {c.serverId && !own && (
                <option value="?" disabled>
                  —
                </option>
              )}
              {choices.map((d) => (
                <option key={d.uid} value={d.uid}>
                  {d.name}
                </option>
              ))}
            </select>
            {foreign ? (
              <div className="nt err" id={`${id}w`}>
                {homeless
                  ? t("rules.pass.homeless")
                  : t("rules.pass.foreign", { name: domains.find((d) => d.uid === target)?.name ?? "" })}
              </div>
            ) : (
              <p className="sub" id={`${id}w`}>
                {t("rules.pass.domainHint")}
              </p>
            )}
          </div>
        )}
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
