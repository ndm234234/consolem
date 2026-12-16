import { depthText } from "./depth";
import type { AccessRole } from "./model";
import type { Words } from "./words";

/** Что изменилось в функциях, общих правах и правах по умолчанию: «+ Экспорт», «Камеры: Просмотр → Нет». */
export function rightsChange(from: AccessRole, to: AccessRole, w: Words): string[] {
  const a = from.global;
  const b = to.global;
  const arrow = (what: string, was: string, now: string) => (was === now ? [] : [`${what}: ${was} → ${now}`]);
  const onOff = (key: string, was: readonly string[], now: readonly string[]) => [
    ...now.filter((x) => !was.includes(x)).map((x) => `+ ${w.label(key, x)}`),
    ...was.filter((x) => !now.includes(x)).map((x) => `− ${w.label(key, x)}`),
  ];
  const isOn = (restr: object) =>
    Object.entries(restr)
      .filter(([, on]) => on)
      .map(([code]) => code);
  const classes = new Set([...Object.keys(from.kindAccess), ...Object.keys(to.kindAccess)]);
  return [
    ...onOff("feature", a.feat, b.feat),
    ...(["map", "alert", "bm"] as const).flatMap((key) =>
      arrow(w.label("global", key), w.label(`level.${key}`, a[key]), w.label(`level.${key}`, b[key])),
    ),
    ...arrow(w.t("access.cmp.userRights"), w.label("level.ur", a.ur), w.label("level.ur", b.ur)),
    ...(a.depth === b.depth
      ? []
      : [w.t("access.role.plan.depth", { from: depthText(a.depth, w.t), to: depthText(b.depth, w.t) })]),
    ...onOff("restriction", isOn(a.restr), isOn(b.restr)),
    ...[...classes].flatMap((c) =>
      arrow(w.cls(c), w.level(c, from.kindAccess[c] ?? null), w.level(c, to.kindAccess[c] ?? null)),
    ),
  ];
}
