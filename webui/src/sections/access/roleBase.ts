import { isRecord } from "../../core/draft/draft";
import type { ReferenceAccess } from "../../core/api/gen/contract.schemas";
import { emptyRights, newRole } from "./edits";
import { levelsOf, type Folders, type Rules } from "./levels";
import { isCodes, roleOf, type AccessRole, type AccessState } from "./model";

/** Класс доступа камер: мастер роли задаёт права на папки только для него. */
export const CAMERAS = "cam";
const MAX_DEPTH = 2;
/** Папки, которые показывает мастер роли. */
export const wizardFolders = (folders: Folders, domain: string | null | undefined) =>
  [...folders.values()].filter((f) => f.depth <= MAX_DEPTH && (!domain || f.domain === domain));

/** Папки, права на которые мастер не показывает или показывает не все: глубокие, чужого домена и права не на камеры. */
export const hiddenFolders = (role: AccessRole, shown: ReadonlySet<string>) =>
  Object.entries(role.folderAccess).filter(
    ([folder, levels]) => !shown.has(folder) || Object.keys(levels).some((cls) => cls !== CAMERAS),
  ).length;

const highest = (levels: readonly string[] | undefined) => levels?.at(-1);

/** Обычные права вместо статуса администратора: наибольшие уровни и все функции, которые объявила система. */
function adminRights(
  reference: Pick<ReferenceAccess, "features" | "globals" | "defaults" | "levels">,
  rules: Rules,
): Pick<AccessRole, "global" | "kindAccess"> {
  const top = (pairs: readonly (readonly [key: string, level: string | undefined])[]) =>
    Object.fromEntries(pairs.flatMap(([key, level]) => (level === undefined ? [] : [[key, level] as const])));
  return {
    global: {
      ...emptyRights(),
      ...top(reference.globals.map((x) => [x.key, highest(reference.levels[x.levels])])),
      ...top([["ur", highest(reference.levels["ur"])]]),
      feat: [...reference.features],
    },
    kindAccess: top([
      ...rules.defaults.map((cls) => [cls, levelsOf(rules, cls).at(-1)] as const),
      ...reference.defaults.map((x) => [x.key, highest(reference.levels[x.levels])] as const),
    ]),
  };
}

/**
 * Права новой роли по основе: «role:id», «tpl:id» или "" — пусто. Копия роли несёт всё, что роль даёт: права на папки
 * и исключения — целиком. Пользователей, номер и статус администратора она не берёт.
 */
export function baseRights(
  state: AccessState,
  reference: Pick<ReferenceAccess, "roleTemplates" | "features" | "globals" | "defaults" | "levels">,
  rules: Rules,
  base: string,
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
  const card = {
    comment: role.comment,
    loginSchedule: role.loginSchedule,
    ...(role.scheduleId !== undefined && { scheduleId: role.scheduleId }),
    supervision: { ...role.supervision },
  };
  if (role.global.unr) return newRole("", { ...card, comment: "", ...adminRights(reference, rules) });
  return newRole("", {
    ...card,
    global: { ...role.global },
    kindAccess: { ...role.kindAccess },
    folderAccess: { ...role.folderAccess },
    objectAccess: { ...role.objectAccess },
  });
}
