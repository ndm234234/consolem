import { toggle } from "./edits";
import type { AccessRole } from "./model";
import { USERS_RIGHT } from "./people";

type Global = AccessRole["global"];
export type UserRightsValue = Pick<Global, "feat" | "ur">;

/** «Настройка прав пользователей»: функция роли и её уровень — одно значение. */
export const userRightsOf = ({ feat, ur }: UserRightsValue): Global["ur"] => (feat.includes(USERS_RIGHT) ? ur : "NO");
export const withUserRights = ({ feat }: UserRightsValue, ur: Global["ur"]): UserRightsValue => ({
  ur,
  feat: toggle(feat, USERS_RIGHT, ur !== "NO"),
});
