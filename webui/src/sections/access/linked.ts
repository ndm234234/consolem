import type { LevelEdit } from "./edits";
import { levelsOf, type Rules, type Target } from "./levels";
import type { AccessRole } from "./model";

const CAMERA = "cam";
const MIC = "mic";
const PTZ = "tel";
/** Что Axxon One задаёт микрофону и телеметрии вместе с уровнем камеры. "" — снять исключение. */
const WITH_CAMERA: Readonly<Record<string, Readonly<Record<typeof MIC | typeof PTZ, string>>>> = {
  "": { mic: "", tel: "" },
  FORBID: { mic: "FORBID", tel: "NO" },
  ONLY_ARCHIVE: { mic: "FULL", tel: "NORMAL" },
  MON_PROT: { mic: "MON", tel: "NORMAL" },
  MON: { mic: "MON", tel: "NORMAL" },
  ARCHIVE: { mic: "FULL", tel: "NORMAL" },
  ARCH_MANAGE: { mic: "FULL", tel: "NORMAL" },
  FULL: { mic: "FULL", tel: "HIGHEST" },
};
/** Уровень микрофона или телеметрии к уровню камеры; undefined — система такого уровня не знает. */
export function levelWith(rules: Rules, camera: string, cls: typeof MIC | typeof PTZ): string | undefined {
  const level = WITH_CAMERA[camera]?.[cls];
  return level === undefined || level === "" || levelsOf(rules, cls).includes(level) ? level : undefined;
}
export const isCamera = (target: Target) => target.classes[0] === CAMERA;
/** Микрофоны камер: объект → его камера. */
export const micsOf = (targets: readonly Target[], cameras: ReadonlySet<string>) =>
  targets.filter((x) => x.classes.includes(MIC) && x.parent !== undefined && cameras.has(x.parent));

const ownLevel = (role: AccessRole, { object, cls }: LevelEdit) => role.objectAccess[object]?.[cls] ?? "";
/** Правки, которые что-то меняют. */
const real = (role: AccessRole, list: readonly LevelEdit[]) => list.filter((e) => ownLevel(role, e) !== e.level);
/** Те же места с нынешними уровнями: вернуть как было. */
export const undoOf = (role: AccessRole, list: readonly LevelEdit[]): LevelEdit[] =>
  list.map((e) => ({ ...e, level: ownLevel(role, e) }));
/** Что из сделанного вместе с камерой ещё стоит: своё изменение человека и сброс заметку о нём снимают. */
export const standing = (role: AccessRole, list: readonly LevelEdit[]) =>
  list.filter((e) => ownLevel(role, e) === e.level);

/**
 * Камеру возвращают без исключения: вместе с ней уходит только то, что ей соответствует. Запрет, который человек
 * дал микрофону отдельно, остаётся.
 */
const inPair = (rules: Rules, role: AccessRole, camera: string, edit: LevelEdit) => {
  const was = ownLevel(role, { object: camera, cls: CAMERA, level: "" });
  return edit.level !== "" || (was !== "" && ownLevel(role, edit) === levelWith(rules, was, edit.cls as typeof MIC));
};
/** Микрофоны, которым вместе с камерами дадут этот уровень. */
export const micsFor = (rules: Rules, role: AccessRole, mics: readonly Target[], level: string) =>
  mics.filter((x) => inPair(rules, role, x.parent ?? "", { object: x.id, cls: MIC, level }));

/** Что меняется вместе с уровнем камеры: её телеметрия и её микрофоны. */
export function withCamera(
  rules: Rules,
  role: AccessRole,
  camera: Target,
  level: string,
  targets: readonly Target[],
): LevelEdit[] {
  if (!isCamera(camera)) return [];
  const tel = camera.classes.includes(PTZ) ? levelWith(rules, level, PTZ) : undefined;
  const mic = levelWith(rules, level, MIC);
  const mics = mic === undefined ? [] : micsOf(targets, new Set([camera.id]));
  return real(role, [
    ...(tel === undefined ? [] : [{ object: camera.id, cls: PTZ, level: tel }]),
    ...mics.map((x) => ({ object: x.id, cls: MIC, level: mic ?? "" })),
  ]).filter((e) => inPair(rules, role, camera.id, e));
}

/** Уровни для отмеченных: класс → уровень, "" — снять исключение. Класса нет — не менять. */
export type BulkLevels = Readonly<Record<string, string>>;
/** Выбрали уровень в панели отмеченных; телеметрия встаёт вслед за камерой, её можно сменить. */
export function pickBulk(
  rules: Rules,
  now: BulkLevels,
  cls: string,
  level: string | undefined,
  classes: readonly string[],
) {
  const next = Object.fromEntries(Object.entries(now).filter(([c]) => c !== cls));
  if (level !== undefined) next[cls] = level;
  const tel = cls === CAMERA && level !== undefined && classes.includes(PTZ) ? levelWith(rules, level, PTZ) : undefined;
  return tel === undefined ? next : { ...next, [PTZ]: tel };
}
/** Правки отмеченным. withMics — и микрофонам отмеченных камер; микрофон, отмеченный сам, берёт уровень из панели. */
export function bulkEdits(
  rules: Rules,
  picked: readonly Target[],
  levels: BulkLevels,
  mics: readonly Target[],
): LevelEdit[] {
  const own = picked.flatMap((x) =>
    x.classes.flatMap((cls) => {
      const level = levels[cls];
      return level === undefined ? [] : [{ object: x.id, cls, level }];
    }),
  );
  const camera = levels[CAMERA];
  const mic = camera === undefined ? undefined : levelWith(rules, camera, MIC);
  const done = new Set(own.map((e) => `${e.cls}|${e.object}`));
  const along = mic === undefined ? [] : mics.filter((x) => !done.has(`${MIC}|${x.id}`));
  return [...own, ...along.map((x) => ({ object: x.id, cls: MIC, level: mic ?? "" }))];
}
