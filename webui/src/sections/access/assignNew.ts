import { assign, together } from "./edits";
import { userOf, type AccessState } from "./model";

/** Назначить роли людям. Кому роль уже назначена, у того её срок прежний. */
export const assignNew = (ids: readonly string[], roleIds: readonly string[], until: string | null) =>
  together(
    ...roleIds.map((roleId) => (s: AccessState) => {
      const fresh = ids.filter((id) => !userOf(s, id)?.roleIds.includes(roleId));
      return assign(fresh, roleId, until)(s);
    }),
  );
