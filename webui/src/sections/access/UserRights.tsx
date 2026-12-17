import "./rights.css";
import { useT } from "../../core/i18n/I18n";
import { useAccess } from "./AccessProvider";
import { Labeled } from "./Controls";
import { roleOf, type AccessRole } from "./model";
import { USERS_RIGHT } from "./people";
import { userRightsOf, withUserRights, type UserRightsValue } from "./rightsLevel";
import { useLabel } from "./useWords";

type Global = AccessRole["global"];
const LEVELS = ["NO", "DEV", "ALL"] as const;

interface Props {
  role: AccessRole;
  locked: boolean;
  onChange: (patch: UserRightsValue) => void;
}
export function UserRights({ role, locked, onChange }: Props) {
  const t = useT();
  const label = useLabel();
  const { admin, server } = useAccess();
  // Дать или снять само право может только администратор. Уровень у роли с правом меняет и тот, кто ведёт права
  const was = roleOf(server, role.id)?.global;
  const manages = !!was && userRightsOf(was) !== "NO";
  const closed = (level: string) => !admin && (level !== "NO") !== manages;
  return (
    <div className="acc-ur">
      <Labeled label={label("feature", USERS_RIGHT)}>
        {(id) => (
          <select
            id={id}
            value={userRightsOf(role.global)}
            disabled={locked || (!admin && !manages)}
            onChange={(e) => onChange(withUserRights(role.global, e.target.value as Global["ur"]))}
          >
            {LEVELS.map((level) => (
              <option key={level} value={level} disabled={closed(level)}>
                {label("level.ur", level)}
              </option>
            ))}
          </select>
        )}
      </Labeled>
      <small>{t(admin || locked ? "rights.ur.note" : "rights.ur.admin")}</small>
    </div>
  );
}
