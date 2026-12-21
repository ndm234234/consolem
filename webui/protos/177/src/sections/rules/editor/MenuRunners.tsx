import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useState } from "react";
import { applyAccess, getAccess, listRoleObjects } from "../../../core/api/gen/contract";
import type { RoleRow, Rule } from "../../../core/api/gen/contract.schemas";
import { ApiError } from "../../../core/api/problem";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { allPages } from "../../../core/units/queries";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { Icon } from "../../../ui/Icon";
import { toast } from "../../../ui/toasts";
import { useRoles } from "../queries";
import { ownLevels, RULE_CLASS, RUN } from "../runRight";

interface Runner {
  role: RoleRow;
  /** Право — исключение для этого правила, а не умолчание роли */
  own: boolean;
}
/** Роли, которые могут запускать правило вручную. Администраторов в списке нет: у них право есть всегда. */
function useRunners(ruleId: string): { roles: RoleRow[]; runners: Runner[] | null } {
  const { can } = useSystem();
  const roles = useRoles().filter((r) => !r.global.unr);
  const special = roles.filter((r) => r.objectAccessCount > 0).map((r) => r.id);
  const { data: own } = useQuery({
    // Первое слово — «access»: после записи прав список перечитается
    queryKey: ["access", "ruleRunners", ruleId, special],
    enabled: can("getAccess") && can("listRoleObjects"),
    queryFn: () => ownLevels(ruleId, special),
  });
  if (!own) return { roles, runners: null };
  const runners = roles.flatMap((role) => {
    const level = own[role.id];
    return (level ?? role.kindAccess[RULE_CLASS]) === RUN ? [{ role, own: level !== undefined }] : [];
  });
  return { roles, runners };
}

/**
 * Под переключателем «Меню оператора»: кто может запускать правило вручную и кнопка «Разрешить роли…».
 * Правила ещё нет — права выдают после его создания (прототип 177).
 */
export function MenuRunners({ rule }: { rule: Rule | null }) {
  const t = useT();
  const { can } = useSystem();
  const [open, setOpen] = useState(false);
  const { roles, runners } = useRunners(rule?.id ?? "");
  if (!rule) return <p className="sub">{t("rules.runners.afterCreate")}</p>;
  if (!can("getAccess") || !runners) return null;
  const write = can("applyAccess");
  return (
    <div className="rl-runners">
      <p className="rl-who">
        {t("rules.pass.who")}
        {runners.length > 0 && ": "}
        {runners.map((x, i) => (
          <Fragment key={x.role.id}>
            {i > 0 && ", "}
            <b>{`«${x.role.name}»`}</b>
          </Fragment>
        ))}
        {runners.length > 0 && "."}
      </p>
      {runners.length === 0 && (
        <div className="nt bk-warn" role="alert">
          <Icon name="triangle-alert" /> {t("rules.runners.nobody")}
        </div>
      )}
      {write && (
        <button type="button" className="btn s" onClick={() => setOpen(true)}>
          {t("rules.runners.allow")}
        </button>
      )}
      {open && <AllowDialog rule={rule} roles={roles} runners={runners} onClose={() => setOpen(false)} />}
    </div>
  );
}

interface AllowProps {
  rule: Rule;
  roles: readonly RoleRow[];
  runners: readonly Runner[];
  onClose: () => void;
}
/** Окно: какие роли смогут запускать правило, и список изменений до записи. */
function AllowDialog({ rule, roles, runners, onClose }: AllowProps) {
  const t = useT();
  const client = useQueryClient();
  const problem = useProblemText();
  const already = new Set(runners.map((x) => x.role.id));
  const [chosen, setChosen] = useState<readonly string[]>([]);
  const toggle = (id: string) => setChosen(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);
  const objectId = `${RULE_CLASS}:${rule.id}`;
  const apply = useMutation({
    mutationFn: async () => {
      // Версия — свежая, а уровни других классов у правила роли остаются как есть
      const { version } = await getAccess();
      const rows = await Promise.all(
        chosen.map(async (roleId) => {
          const objects = await allPages((page) => listRoleObjects(roleId, { limit: 1000, ...page }));
          const levels: Record<string, unknown> = objects.find((o) => o.objectId === objectId)?.levels ?? {};
          return { roleId, levels };
        }),
      );
      return applyAccess({
        version,
        changes: rows.map(({ roleId, levels }) => ({
          kind: "roleObject" as const,
          id: roleId,
          op: "set" as const,
          value: { objectId, levels: { ...levels, [RULE_CLASS]: RUN } },
        })),
        history: rows.map(({ roleId }) => ({ text: line(roleId), roleId })),
        cellHistory: rows.map(({ roleId, levels }) => ({
          roleId,
          key: objectId,
          field: RULE_CLASS,
          from: typeof levels[RULE_CLASS] === "string" ? levels[RULE_CLASS] : null,
          to: RUN,
        })),
      });
    },
    onSuccess: async () => {
      // Экран меняется после ответа сервера: права читаются заново
      await client.invalidateQueries({ queryKey: ["access"] });
      toast(t("rules.runners.done", { n: chosen.length }));
      onClose();
    },
  });
  const nameOf = (id: string) => roles.find((r) => r.id === id)?.name ?? id;
  const line = (id: string) => t("rules.runners.line", { role: nameOf(id), rule: rule.name });
  const stale = apply.error instanceof ApiError && apply.error.status === 412;
  return (
    <Dialog
      title={t("rules.runners.title")}
      onClose={onClose}
      foot={
        <>
          <Button onClick={onClose}>{t("rules.cancel")}</Button>
          <Button primary busy={apply.isPending} disabled={chosen.length === 0} onClick={() => apply.mutate()}>
            {t("rules.runners.apply")}
          </Button>
        </>
      }
    >
      <p className="sub">{t("rules.runners.hint")}</p>
      <div role="group" aria-label={t("rules.runners.roles")}>
        {roles.map((r) => (
          <label key={r.id} className="rl-opt rn-opt">
            <input
              type="checkbox"
              checked={already.has(r.id) || chosen.includes(r.id)}
              disabled={already.has(r.id)}
              onChange={() => toggle(r.id)}
            />
            <span>{already.has(r.id) ? t("rules.runners.already", { name: r.name }) : r.name}</span>
          </label>
        ))}
      </div>
      <div className="rl-th">{t("rules.runners.changes")}</div>
      {chosen.length > 0 ? (
        <ul className="rl-tl">
          {chosen.map((id) => (
            <li key={id}>{line(id)}</li>
          ))}
        </ul>
      ) : (
        <p className="sub">{t("rules.runners.noChanges")}</p>
      )}
      {apply.error && (
        <div className="nt err" role="alert">
          {stale ? t("access.stale") : problem(apply.error)}
        </div>
      )}
    </Dialog>
  );
}
