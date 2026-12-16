import { useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { MaskWindow } from "../../ui/MaskWindow";
import { toast } from "../../ui/toasts";
import { useAccess } from "./AccessProvider";
import { isFixed, needsPassword, takeRoles } from "./dropRoles";
import { assign, toggle, together } from "./edits";
import { groupsOf, type User } from "./model";
import { DraftFoot } from "./PickUsers";
import { RolePicks } from "./RolePicks";
import type { Drop } from "./useDropRoles";

interface Props {
  user: User;
  /** Снять роли: после последней — с вопросом */
  drop: (what: Drop) => void;
  onClose: () => void;
}
/** «Изменить роли…»: все личные роли пользователя одним окном. */
export function UserRolesDialog({ user, drop, onClose }: Props) {
  const t = useT();
  const { feature } = useSystem();
  const { state, admin, change } = useAccess();
  // Отбор «Назначенные» — по тому, что было до окна: снятый флажок строку не прячет
  const [given] = useState(user.roleIds);
  const [picked, setPicked] = useState<readonly string[]>(user.roleIds);
  // Разница — с тем, что было до окна: роль, которую тем временем дал или снял другой, окно не трогает
  const added = picked.filter((id) => !given.includes(id));
  const gone = given.filter((id) => !picked.includes(id));
  const groups = (roleId: string) =>
    groupsOf(state, user.id)
      .filter((g) => g.roleIds.includes(roleId))
      .map((g) => `«${g.name}»`)
      .join(", ");
  const done = () => {
    const said = () => toast(t("access.roles.changed", { login: user.login }));
    // Новые роли есть — без ролей пользователь не останется
    if (!added.length) drop({ ids: [user.id], roleIds: gone, onDone: said });
    else {
      const give = added.map((id) => assign(user.id, id));
      if (!change(together(takeRoles([user.id], gone), ...give))) return;
      if (needsPassword(state, [user.id], added)) toast(t("access.password.notAdmin"));
      else said();
    }
    onClose();
  };
  return (
    <MaskWindow
      title={t("access.roles.editTitle", { login: user.login })}
      size="m"
      esc
      onClose={onClose}
      foot={<DraftFoot n={added.length + gone.length} onClose={onClose} onDone={done} />}
    >
      <RolePicks
        value={picked}
        given={given}
        roles={state.roles.filter((r) => admin || !r.global.unr || user.roleIds.includes(r.id))}
        note={(r) => {
          const list = groups(r.id);
          return list ? t("access.roles.viaGroup", { list }) : undefined;
        }}
        off={(r) =>
          isFixed(state, user, r.id) && user.roleIds.includes(r.id) ? t("access.builtin.keepRole") : undefined
        }
        onToggle={(id, on) => setPicked(toggle(picked, id, on))}
      />
      {feature("accessRoleUntil") && (
        <p className="acc-hint" style={{ marginBlockStart: 12 }}>
          {t("access.roles.termHint")}
        </p>
      )}
    </MaskWindow>
  );
}
