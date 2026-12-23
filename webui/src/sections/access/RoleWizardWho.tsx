import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { useAccess } from "./AccessProvider";
import { roleOf } from "./model";
import { holders, isPast } from "./people";
import { MODES, type Who } from "./roleWho";
import { RoleWizardPick } from "./RoleWizardPick";
import { useFreeLogin } from "./useLoginRules";
import { UserFields } from "./UserWizard";
import { TermField } from "./Wizard";

interface Props {
  value: Who;
  base: string;
  onChange: (patch: Partial<Who>) => void;
}
export function RoleWizardWho({ value, base, onChange }: Props) {
  const t = useT();
  const { can, feature } = useSystem();
  const { today } = useAccess();
  const free = useFreeLogin();
  // Система без сроков назначений (с 0.77.0): срока не спрашивают
  const term = (label: string) =>
    feature("accessRoleUntil") && (
      <TermField
        label={label}
        value={value.until}
        error={isPast(value.until, today) && t("access.datePast")}
        onChange={(until) => onChange({ until })}
      />
    );
  return (
    <>
      <SameAs value={value} base={base} onChange={onChange} />
      <div className="acc-seg">
        {MODES.map((mode) => (
          <button
            key={mode}
            type="button"
            className={mode === value.mode ? "on" : ""}
            aria-pressed={mode === value.mode}
            onClick={() =>
              onChange({
                mode,
                ...(mode === "new" && !value.user.login && { user: { ...value.user, login: free() } }),
              })
            }
          >
            {t(`access.who.${mode}`)}
          </button>
        ))}
      </div>
      {value.mode === "none" && (
        <p className="acc-hint" style={{ marginBlockStart: 12 }}>
          {t("access.who.noneHint")}
        </p>
      )}
      {value.mode === "new" && (
        <>
          {value.lost && (
            <div className="nt" style={{ marginBlockStart: 12 }}>
              {t("access.catalogPassword.again")}
            </div>
          )}
          <UserFields value={value.user} onChange={(patch) => onChange({ user: { ...value.user, ...patch } })} />
          {term(t("access.roleUntil"))}
        </>
      )}
      {value.mode === "pick" && (
        <RoleWizardPick value={value} onChange={onChange}>
          {term(t("access.who.term"))}
          {can("listAccessGroups") && feature("accessRoleUntil") && (
            <p className="acc-hint" style={{ marginBlockStart: 6 }}>
              {t("access.who.groupTerm")}
            </p>
          )}
        </RoleWizardPick>
      )}
    </>
  );
}

/** Роль на основе существующей — назначить тем же. */
function SameAs({ value, base, onChange }: Props) {
  const t = useT();
  const { state, myId } = useAccess();
  const role = base.startsWith("role:") ? roleOf(state, base.slice(5)) : undefined;
  if (!role) return null;
  const groups = state.groups.filter((g) => g.roleIds.includes(role.id));
  const groupIds = groups.map((g) => g.id);
  const userIds = state.users.filter((u) => u.id !== myId && u.roleIds.includes(role.id)).map((u) => u.id);
  if (!groupIds.length && !userIds.length) return null;
  const done =
    value.mode === "pick" &&
    groupIds.every((id) => value.groupIds.includes(id)) &&
    userIds.every((id) => value.userIds.includes(id));
  const parts = [
    groups.length &&
      t("access.who.sameGroups", { n: groups.length, list: groups.map((g) => `«${g.name}»`).join(", ") }),
    userIds.length && t("access.who.personally", { n: userIds.length }),
  ];
  return (
    <div className="nt acc-pk-same">
      <div>
        {t("access.who.same", {
          name: role.name,
          n: holders(state, role.id).filter((u) => u.id !== myId).length,
          list: parts.filter(Boolean).join("; "),
        })}
      </div>
      {done ? (
        <span className="sub" style={{ whiteSpace: "nowrap" }}>
          <Icon name="check" size={12} />
          {` ${t("access.who.sameDone")}`}
        </span>
      ) : (
        <Button
          small
          onClick={() =>
            onChange({
              mode: "pick",
              groupIds: [...new Set([...value.groupIds, ...groupIds])],
              userIds: [...new Set([...value.userIds, ...userIds])],
            })
          }
        >
          {t("access.who.sameDo")}
        </Button>
      )}
    </div>
  );
}
