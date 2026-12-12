import type { Settings } from "./family";

/** Зоны других видов: какие фигуры рисуют детектору вида other (пробелы F129, F180, F226, F134, F135). */
export interface ZoneMode {
  /** Заголовок раздела */
  title: "det.zm.zones" | "det.zm.area" | "det.zm.areas" | "det.zm.lineArea";
  /** Одна область: новая заменяет прежнюю */
  one?: true;
  /** Прямоугольники: only — только прямоугольник, pick — прямоугольник или многоугольник на выбор */
  rect?: "only" | "pick";
  /** Линия A–B в zone с направлением; область — в extraZones */
  line?: true;
  /** Зона зовётся «Область N», а не «Зона N» */
  area?: true;
}
const MODES: Readonly<Record<string, ZoneMode>> = {
  pose: { title: "det.zm.zones" },
  stoppedObject: { title: "det.zm.zones" },
  fight: { title: "det.zm.area", one: true, rect: "only", area: true },
  objectPresence: { title: "det.zm.areas", rect: "pick", area: true },
  wrongDirection: { title: "det.zm.lineArea", one: true, line: true, area: true },
};
/** Режим зон детектора; нет режима или у схемы вида нет поля zone — зон окно не рисует. */
export function zoneModeOf({ family, values, has }: Pick<Settings, "family" | "values" | "has">): ZoneMode | null {
  const kind = values["analyticsKind"];
  if (family !== "other" || typeof kind !== "string" || !has("zone")) return null;
  return MODES[kind] ?? null;
}

/** Мастер «Добавить детекторы»: зона вида без своих фигур — одна, прямоугольник или полигон (старая dcShapes). */
const PLAIN: ZoneMode = { title: "det.zm.zones", one: true, rect: "pick" };
/** Фигуры зоны в мастере: свои у драки, нейроклассификатора и запрещённого направления; у детектора линии — линия
 * (null); у остальных видов с полем zone — одна зона. */
export function wizardModeOf(s: Pick<Settings, "family" | "values" | "has">): ZoneMode | null {
  const mode = zoneModeOf(s);
  if (mode?.rect || mode?.line) return mode;
  return s.family === "linecross" ? null : PLAIN;
}
