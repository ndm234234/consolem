// Метки в списке видов пункта правила: не вид, а условие на объект. «@ptz» — события поворотной камеры (ptz.*):
// их шлёт только камера с PTZ. Метка едет вместе с видами, чтобы подпись правила, «Состав», проверки и окно выбора
// считали одни и те же камеры (как devTypes «@ptz» в старой консоли)
export const PTZ = "@ptz";

const isMark = (k: string) => k.startsWith("@");
/** Виды события с метками */
export const markedKinds = (event: string, kinds: readonly string[]): readonly string[] =>
  event.startsWith("ptz.") && !kinds.includes(PTZ) ? [...kinds, PTZ] : kinds;
/** Только виды, без меток: для запросов к серверу и слов */
export const realKinds = (kinds: readonly string[]): string[] => kinds.filter((k) => !isMark(k));
/** Только поворотные камеры */
export const ptzOnly = (kinds: readonly string[] | null | undefined) => !!kinds?.includes(PTZ);
/** Объект годится меткам */
export const meetsMarks = (
  kinds: readonly string[] | null | undefined,
  properties: Readonly<Record<string, unknown>>,
) => !ptzOnly(kinds) || properties["ptz"] === true;
