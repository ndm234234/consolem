import type { Settings } from "./family";

/** Зоны других видов: какие фигуры рисуют детектору вида other (пробелы F129, F180, F226, F134, F135). */
export interface ZoneMode {
  /** Заголовок раздела */
  title: "det.zm.zones" | "det.zm.area" | "det.zm.areas" | "det.zm.lineArea" | "det.zm.ignore" | "pipe.zone";
  /** Одна область: новая заменяет прежнюю */
  one?: true;
  /** Прямоугольники: only — только прямоугольник, pick — прямоугольник или многоугольник на выбор */
  rect?: "only" | "pick";
  /** Линия A–B в zone с направлением; область — в extraZones */
  line?: true;
  /** Зона зовётся «Область N», а не «Зона N» */
  area?: true;
  /** Исключений у вида нет */
  noEx?: true;
  /** Только зоны игнорирования (исключения) */
  exOnly?: true;
}
const MODES: Readonly<Record<string, ZoneMode>> = {
  pose: { title: "det.zm.zones" },
  stoppedObject: { title: "det.zm.zones" },
  fight: { title: "det.zm.area", one: true, rect: "only", area: true },
  objectPresence: { title: "det.zm.areas", rect: "pick", area: true },
  wrongDirection: { title: "det.zm.lineArea", one: true, line: true, area: true },
  // Виды аналитики (прототип 158, старая DW_ZMODE). Тепловая карта — только зоны игнорирования
  fireSmoke: { title: "det.zm.areas", rect: "pick", area: true },
  neuralCounter: { title: "det.zm.zones" },
  ppe: { title: "det.zm.zones", noEx: true },
  barcode: { title: "det.zm.zones" },
  queue: { title: "det.zm.zones" },
  unattendedMoney: { title: "det.zm.zones" },
  floatingObjects: { title: "det.zm.area", one: true, area: true, noEx: true },
  humanTracker: { title: "det.zm.zones" },
  // Составной детектор (профиль 1.25): одна зона, исключений нет. Зовётся зоной, а не областью: рядом — «Время в зоне»
  rulePipeline: { title: "pipe.zone", one: true, rect: "pick", noEx: true },
  heatmap: { title: "det.zm.ignore", exOnly: true },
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
