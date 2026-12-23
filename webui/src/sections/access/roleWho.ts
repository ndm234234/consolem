import { groupOf, type AccessState } from "./model";
import { NEW_USER, type NewUserForm } from "./newUserForm";

export const MODES = ["none", "pick", "new"] as const;
/** Кому назначить новую роль. */
export interface Who {
  mode: (typeof MODES)[number];
  groupIds: readonly string[];
  userIds: readonly string[];
  user: NewUserForm;
  until: string;
  /** Пароль нового пользователя вводили: сам он свёрнутое окно не переживает */
  lost?: boolean;
}
export const NO_ONE: Who = { mode: "none", groupIds: [], userIds: [], user: NEW_USER, until: "" };
/** Сколько людей получит роль: лично и через группы, без повторов. */
export const receivers = (state: AccessState, { userIds, groupIds }: Who) =>
  new Set([...userIds, ...groupIds.flatMap((id) => groupOf(state, id)?.memberIds ?? [])]).size;
