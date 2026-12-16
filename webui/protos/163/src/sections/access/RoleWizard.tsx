import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { toast } from "../../ui/toasts";
import { useAccess } from "./AccessProvider";
import { nameProblem } from "./checks";
import { Labeled } from "./Controls";
import { addRole, addUser, assign, patchGroups, toggle, together } from "./edits";
import type { AccessRole } from "./model";
import { isPast } from "./people";
import { NO_ONE, receivers, type Who } from "./roleWho";
import { RoleWizardReview } from "./RoleWizardReview";
import { RoleWizardRights } from "./RoleWizardRights";
import { RoleWizardWho } from "./RoleWizardWho";
import { Supervision } from "./Supervision";
import { useBaseRights } from "./useBaseRights";
import { useGo } from "./useGo";
import { useAccessReference, useLabel } from "./useWords";
import { userOfForm, useUserProblem } from "./UserWizard";
import { useProblem, Wizard, WizardField } from "./Wizard";
import { dropWizard, useForm } from "./wizardStore";

/** «Новая роль»: что роль даёт → кому → проверка. Всё идёт в черновик. */
export function RoleWizard() {
  const t = useT();
  const go = useGo();
  const problem = useProblem();
  const rightsOf = useBaseRights();
  const { can, feature } = useSystem();
  const { state, today, change } = useAccess();
  const form = useForm("role", { step: 0, base: "", role: rightsOf(""), who: NO_ONE });
  const { step, base, role, who: asked } = form.value;
  // Чего система не объявила (с 0.77.0), того нет и в черновике: групп и срока назначения
  const who = {
    ...asked,
    until: feature("accessRoleUntil") ? asked.until : "",
    groupIds: can("listAccessGroups") ? asked.groupIds : [],
  };
  const userWhy = useUserProblem(who.user);
  const put = (patch: Partial<AccessRole>) => form.put({ role: { ...role, ...patch } });
  const named = nameProblem(state.roles, role.name);
  const why = named === "access.nameTaken" ? "access.roleTaken" : named;
  const name = role.name.trim();
  const late = (who.mode === "new" || who.userIds.length > 0) && isPast(who.until, today);
  const whoWhy = () => {
    if (who.mode === "none") return null;
    if (who.mode === "new" && userWhy) return userWhy;
    if (who.mode === "pick" && !who.groupIds.length && !who.userIds.length) return t("access.pickSomeone");
    return late ? problem("access.roleTermTitle", "access.datePast") : null;
  };
  const getters =
    who.mode === "new"
      ? who.user.login.trim() && t("access.who.one", { login: who.user.login.trim() })
      : who.mode === "pick" && t("access.who.many", { n: receivers(state, who) });
  const done = () => {
    const made = { ...role, name, comment: role.comment.trim() };
    if (!change(together(addRole(made), give(made.id, who, today)))) return;
    dropWizard("role");
    toast(t("access.roleAdded", { name }));
    go(`role:${made.id}`, "global");
  };
  return (
    <Wizard
      id="role"
      title={t("access.newRole")}
      at={step}
      onStep={(to) => form.put({ step: to })}
      sum={[name && t("access.roleTitle", { name }), getters].filter(Boolean).join(" · ")}
      onDone={done}
      steps={[
        {
          size: "m",
          why: problem("access.roleName", why),
          body: (
            <RoleStep
              role={role}
              base={base}
              error={why && t(why)}
              onChange={put}
              // Имя, которое уже ввели, остаётся
              onBase={(next) => form.put({ base: next, role: { ...rightsOf(next), id: role.id, name: role.name } })}
            />
          ),
        },
        { size: "xl tall split", body: <RoleWizardRights role={role} base={base} onChange={put} /> },
        {
          size: who.mode === "pick" ? "xl tall split" : "l",
          why: whoWhy(),
          body: <RoleWizardWho value={who} base={base} onChange={(patch) => form.put({ who: { ...who, ...patch } })} />,
        },
        { size: "l", body: <RoleWizardReview role={role} base={base} who={who} /> },
      ]}
    />
  );
}

/** Назначить новую роль выбранным. */
function give(roleId: string, who: Who, today: string) {
  const ends = who.until ? { [roleId]: who.until } : {};
  if (who.mode === "new") return addUser(userOfForm(who.user, today, { roleIds: [roleId], roleUntil: ends }));
  if (who.mode === "none") return together();
  return together(
    assign(who.userIds, roleId, who.until || null),
    patchGroups(who.groupIds, (g) => ({ roleIds: toggle(g.roleIds, roleId, true) })),
  );
}

interface StepProps {
  role: AccessRole;
  base: string;
  error: string | null;
  onChange: (patch: Partial<AccessRole>) => void;
  onBase: (base: string) => void;
}
const HINT = { marginBlockStart: 6 };
function RoleStep({ role, base, error, onChange, onBase }: StepProps) {
  const t = useT();
  const label = useLabel();
  const { feature } = useSystem();
  const { roleTemplates, loginSchedules } = useAccessReference();
  const { state } = useAccess();
  return (
    <>
      <WizardField
        label={t("access.roleName")}
        value={role.name}
        error={error}
        placeholder={t("access.roleNameHint")}
        onChange={(name) => onChange({ name })}
      />
      <div className="acc-wz-f">
        <Labeled label={t("access.basedOn")}>
          {(id) => (
            <select id={id} value={base} onChange={(e) => onBase(e.target.value)}>
              <option value="">{t("access.blankRole")}</option>
              <optgroup label={t("access.templates")}>
                {roleTemplates.map((x) => (
                  <option key={x.id} value={`tpl:${x.id}`}>
                    {label("template", x.id)}
                  </option>
                ))}
              </optgroup>
              <optgroup label={t("access.existingRoles")}>
                {state.roles.map((r) => (
                  <option key={r.id} value={`role:${r.id}`}>
                    {r.name}
                  </option>
                ))}
              </optgroup>
            </select>
          )}
        </Labeled>
        <p className="acc-hint" style={HINT}>
          {t("access.basedOnHint")}
        </p>
      </div>
      <WizardField label={t("access.comment")} value={role.comment} onChange={(comment) => onChange({ comment })} />
      {feature("accessLoginSchedule") && (
        <div className="acc-wz-f">
          <Labeled label={t("access.loginSchedule")}>
            {(id) => (
              <select
                id={id}
                value={role.loginSchedule}
                onChange={(e) => onChange({ loginSchedule: Number(e.target.value) })}
              >
                {loginSchedules.map((code) => (
                  <option key={code} value={code}>
                    {label("schedule", String(code))}
                  </option>
                ))}
              </select>
            )}
          </Labeled>
          <p className="acc-hint" style={HINT}>
            {t("access.loginScheduleHint")}
          </p>
        </div>
      )}
      {feature("accessSupervision") && (
        <div className="acc-wz-f">
          <Supervision role={role} locked={false} short onChange={(supervision) => onChange({ supervision })} />
          <p className="acc-hint" style={HINT}>
            {t("access.supervisionHint")}
          </p>
        </div>
      )}
    </>
  );
}
