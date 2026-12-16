import { isRecord } from "../../core/draft/draft";
import type { ReferenceAccess } from "../../core/api/gen/contract.schemas";
import { emptyRights, newRole } from "./edits";
import type { Folders } from "./levels";
import { isCodes, roleOf, type AccessRole, type AccessState } from "./model";

/** Класс доступа камер: мастер роли задаёт права на папки только для него. */
export const CAMERAS = "cam";
const MAX_DEPTH = 2;
/** Папки, которые показывает мастер роли. */
export const wizardFolders = (folders: Folders, domain: string | null | undefined) =>
  [...folders.values()].filter((f) => f.depth <= MAX_DEPTH && (!domain || f.domain === domain));

/**
 * Права новой роли по основе: «role:id», «tpl:id» или "" — пусто. У роли берут всё, кроме прав на объекты,
 * прав на папки, которых мастер не показывает, назначений и статуса администратора.
 */
export function baseRights(
  state: AccessState,
  reference: Pick<ReferenceAccess, "roleTemplates" | "features" | "globals" | "defaults" | "levels">,
  base: string,
  shown: ReadonlySet<string>,
): AccessRole {
  const [, what, id = ""] = /^(role|tpl):(.*)$/.exec(base) ?? [];
  const role = what === "role" ? roleOf(state, id) : undefined;
  const rights = what === "tpl" ? reference.roleTemplates.find((x) => x.id === id)?.rights : undefined;
  if (rights) {
    // Чего эта система не объявила, то сервер не примет
    const knows = (levels: string | undefined, level: unknown) =>
      levels !== undefined && (reference.levels[levels] ?? []).some((x) => x === level);
    const { kindAccess, feat, ...global } = rights;
    const globals = Object.entries(global).filter(([key, level]) =>
      knows(reference.globals.find((x) => x.key === key)?.levels, level),
    );
    const kinds = Object.entries(isRecord(kindAccess) ? kindAccess : {}).filter(([key, level]) =>
      knows(reference.defaults.find((x) => x.key === key)?.levels, level),
    );
    return newRole("", {
      global: {
        ...emptyRights(),
        ...Object.fromEntries(globals),
        feat: (isCodes(feat) ? feat : []).filter((x) => reference.features.includes(x)),
      },
      kindAccess: Object.fromEntries(kinds) as AccessRole["kindAccess"],
    });
  }
  if (!role) return newRole("");
  const folderAccess = Object.fromEntries(
    Object.entries(role.folderAccess).flatMap(([folder, levels]) => {
      const level = levels[CAMERAS];
      return level && shown.has(folder) ? [[folder, { [CAMERAS]: level }]] : [];
    }),
  );
  return newRole("", {
    comment: role.comment,
    loginSchedule: role.loginSchedule,
    supervision: { ...role.supervision },
    global: { ...role.global, unr: false },
    kindAccess: { ...role.kindAccess },
    folderAccess,
  });
}
