import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useAccess } from "./AccessProvider";
import type { CopySource } from "./copyUser";
import { roleOf, type UserGroup } from "./model";
import { useDate } from "./useWords";

/** С кого копия и что консоль не перенесла. */
export function CopyNote({ copy }: { copy: CopySource }) {
  const t = useT();
  const date = useDate();
  const terms = useSystem().feature("accessRoleUntil");
  const quoted = (names: readonly string[]) =>
    names.map((name) => t("access.role.schedule.named", { name })).join(", ");
  const lines = [
    copy.ldap && t("lists.copy.ldap"),
    !!copy.catalogRoles?.length &&
      t("lists.copy.catalogRoles", { n: copy.catalogRoles.length, list: quoted(copy.catalogRoles) }),
    terms && copy.expired.length > 0 && t("lists.copy.expired", { n: copy.expired.length, list: quoted(copy.expired) }),
    copy.admin.length > 0 && t("lists.copy.admin", { list: quoted(copy.admin) }),
    copy.adminGroups.length > 0 &&
      t("lists.copy.adminGroups", { n: copy.adminGroups.length, list: quoted(copy.adminGroups) }),
    copy.accountEnd && t("lists.copy.accountEnd", { date: date(copy.accountEnd) }),
  ].filter((x) => typeof x === "string");
  return (
    <div className="nt acc-copy">
      <b>{t("lists.copy.of", { login: copy.login })}</b>
      {lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
    </div>
  );
}

interface GroupsProps {
  groups: readonly UserGroup[];
  value: readonly string[];
  onToggle: (id: string, on: boolean) => void;
}
/** Группы, в которые войдёт копия. От каждой можно отказаться. */
export function GroupPicks({ groups, value, onToggle }: GroupsProps) {
  const t = useT();
  const { state } = useAccess();
  return (
    <fieldset className="acc-copy-g">
      <legend>{t("access.groups")}</legend>
      <div className="acc-ulist">
        {groups.map((g) => (
          <label key={g.id} className="acc-chk">
            <input type="checkbox" checked={value.includes(g.id)} onChange={(e) => onToggle(g.id, e.target.checked)} />{" "}
            <span>
              {g.name}{" "}
              <span className="sub">
                {g.roleIds.length
                  ? t("lists.copy.groupRoles", {
                      n: g.roleIds.length,
                      list: g.roleIds.map((id) => roleOf(state, id)?.name ?? id).join(", "),
                    })
                  : t("lists.copy.groupNoRoles")}
              </span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
