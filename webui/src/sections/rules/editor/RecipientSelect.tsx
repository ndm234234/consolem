import { useQuery } from "@tanstack/react-query";
import { listAccessUsers } from "../../../core/api/gen/contract";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { allPages } from "../../../core/units/queries";
import { useRoles } from "../queries";

interface Props {
  label: string;
  value: string;
  onChange: (value: string) => void;
}
const ROLE = "role:";

/** Пользователи «Доступа», которые могут получать уведомления: включённые. */
export function useRecipients() {
  const { can, limits } = useSystem();
  const roles = useRoles();
  const users =
    useQuery({
      queryKey: ["access", "users", "all"],
      queryFn: () => allPages((page) => listAccessUsers({ limit: limits.pageMax, ...page })),
      enabled: can("listAccessUsers"),
      staleTime: 60_000,
    }).data ?? [];
  return { roles, users: users.filter((u) => u.enabled) };
}

/**
 * «Кому» у push: пользователь (логин) или роль (role:<id>), как «Кому» в Axxon One. Списка пользователей нет
 * (нет права, сервер не отдал) — текстовое поле: получателя всё равно можно вписать. Прежнее значение не из списка
 * остаётся пунктом.
 */
export function RecipientSelect({ label, value, onChange }: Props) {
  const t = useT();
  const { roles, users } = useRecipients();
  if (!users.length)
    return (
      <div className="rl-f">
        <input
          type="text"
          placeholder={label}
          aria-label={label}
          title={t("rules.recip.text")}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </div>
    );
  const known = value === "" || roles.some((r) => `${ROLE}${r.id}` === value) || users.some((u) => u.login === value);
  return (
    <div className="rl-f">
      <select aria-label={label} title={t("rules.recip.tip")} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{t("rules.pick")}</option>
        {!known && <option value={value}>{value}</option>}
        {roles.length > 0 && (
          <optgroup label={t("rules.recip.roles")}>
            {roles.map((r) => (
              <option key={r.id} value={`${ROLE}${r.id}`}>
                {r.name}
              </option>
            ))}
          </optgroup>
        )}
        <optgroup label={t("rules.recip.users")}>
          {users.map((u) => (
            <option key={u.id} value={u.login}>
              {u.name && u.name !== u.login ? `${u.login} — ${u.name}` : u.login}
            </option>
          ))}
        </optgroup>
      </select>
    </div>
  );
}
