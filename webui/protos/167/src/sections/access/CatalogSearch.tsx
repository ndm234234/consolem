import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useAccess } from "./AccessProvider";
import { Labeled } from "./Controls";
import { toggle } from "./edits";
import {
  fromTemplate,
  isStrong,
  MODES,
  TEMPLATE_NAMES,
  templateOf,
  type Mode,
  type Search,
  type Template,
} from "./catalogModes";
import { useWords } from "./useWords";

interface FieldsProps {
  value: Search;
  disabled?: boolean;
  onChange: (patch: Partial<Search>) => void;
}
/** Что и как искать в каталоге: режим, шаблон, фильтры, атрибуты. */
export function SearchFields({ value, disabled = false, onChange }: FieldsProps) {
  const t = useT();
  const mode = value.searchMode;
  // Система без режимов ищет и пользователей, и группы: фильтр пользователей действует всегда
  const full = useSystem().feature("accessCatalogSearch");
  const template = templateOf(value.dnAttr);
  const text = (key: Exclude<keyof Search, "searchMode">, label: string, off?: string) => (
    <Labeled label={label}>
      {(id) => (
        <input
          id={id}
          type="text"
          autoComplete="off"
          value={value[key]}
          disabled={disabled || off !== undefined}
          title={off}
          onChange={(e) => onChange({ [key]: e.target.value })}
        />
      )}
    </Labeled>
  );
  if (!full)
    return (
      <div className="g acc-g3">
        {text("filter", t("access.userFilter"))}
        {text("loginAttr", t("access.loginAttr"))}
        {text("nameAttr", t("access.nameAttr"))}
      </div>
    );
  return (
    <>
      <div className="g">
        <Labeled label={t("ldap.mode")}>
          {(id) => (
            <select
              id={id}
              value={mode}
              disabled={disabled}
              onChange={(e) => onChange({ searchMode: e.target.value as Mode })}
            >
              {MODES.map((x) => (
                <option key={x} value={x}>
                  {t(`ldap.mode.${x}`)}
                </option>
              ))}
            </select>
          )}
        </Labeled>
        <Labeled label={t("ldap.template")}>
          {(id) => (
            <select
              id={id}
              value={template ?? ""}
              disabled={disabled}
              title={t("ldap.template.note")}
              onChange={(e) => onChange(fromTemplate(value, e.target.value as Template))}
            >
              {!template && (
                <option value="" disabled>
                  {t("ldap.template.own")}
                </option>
              )}
              {Object.entries(TEMPLATE_NAMES).map(([x, name]) => (
                <option key={x} value={x}>
                  {name}
                </option>
              ))}
            </select>
          )}
        </Labeled>
      </div>
      <p className="acc-hint" style={{ margin: "6px 0 10px" }}>
        {t(`ldap.modeHint.${mode}`)}
      </p>
      <div className="g">
        {text("filter", t("access.userFilter"), mode === "groups" ? t("ldap.off.groups") : undefined)}
        {text("groupFilter", t("ldap.groupFilter"), mode === "users" ? t("ldap.off.users") : undefined)}
      </div>
      <div className="g acc-g3" style={{ marginBlockStart: 12 }}>
        {text("loginAttr", t("access.loginAttr"))}
        {text("nameAttr", t("access.nameAttr"))}
        {text("dnAttr", t("ldap.dnAttr"))}
      </div>
    </>
  );
}

interface RolesProps {
  mode: Mode;
  value: readonly string[];
  disabled?: boolean;
  onChange: (roleIds: string[]) => void;
}
/** Роли тех, кого система создаст при первом входе. Ролей нет — не создаёт. */
export function NewUserRoles({ mode, value, disabled = false, onChange }: RolesProps) {
  const t = useT();
  const words = useWords();
  const { state, admin } = useAccess();
  if (mode === "groups") return <p className="acc-hint">{t("ldap.newUsers.inGroups")}</p>;
  const strong = state.roles.some((r) => isStrong(r) && value.includes(r.id));
  return (
    <>
      <p className="acc-hint">{t(value.length ? "ldap.newUsers.note" : "ldap.newUsers.none")}</p>
      {strong && <div className="nt err">{t("ldap.newUsers.admins")}</div>}
      <div className="acc-ulist" role="group" aria-label={t("ldap.newUsers")}>
        {state.roles.map((r) => {
          const off = !admin && isStrong(r);
          return (
            <label
              key={r.id}
              className={off ? "acc-chk dim" : "acc-chk"}
              title={off ? t("ldap.newUsers.adminOnly") : undefined}
            >
              <input
                type="checkbox"
                checked={value.includes(r.id)}
                disabled={disabled || off}
                onChange={(e) => onChange(toggle(value, r.id, e.target.checked))}
              />{" "}
              <span>
                {r.name} <span className="sub">— {words.rights(r)}</span>
              </span>
            </label>
          );
        })}
      </div>
    </>
  );
}
