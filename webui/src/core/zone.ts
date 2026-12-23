import { createStore } from "zustand/vanilla";

/** Пояс системы: даты в полях и «сегодня» — по нему, а не по часам браузера. */
const zone = createStore<{ timeZone?: string }>(() => ({}));
export const setZone = (timeZone: string) => zone.setState({ timeZone });

/** Время на часах системы, будто оно в UTC. */
function wall(ms: number): number {
  const at = new Intl.DateTimeFormat("sv-SE", { ...zone.getState(), dateStyle: "short", timeStyle: "medium" }).format(
    ms,
  );
  // Год — шестью цифрами со знаком: 202-й год Intl пишет как «202-12-20», и без нулей дата не разбирается
  return Date.parse(`+${at.replace(" ", "T").padStart(21, "0")}Z`) + (((ms % 1000) + 1000) % 1000);
}
/** Когда на часах системы это время; NaN — время не разобрать. */
function fromWall(asUtc: number): number {
  const guess = asUtc - (wall(asUtc) - asUtc);
  // Рядом с переводом часов смещение другое
  return asUtc - (wall(guess) - guess);
}

/** «2026-12-08T11:12:01» на часах системы. */
export const wallIso = (ms: number) => new Date(wall(ms)).toISOString().slice(0, 19);
/** Значение поля datetime-local. */
export const localInput = (ms: number) => wallIso(ms).slice(0, 16);
/** Год в поле даты дописан. Его пишут по цифре: после первой поле уже отдаёт «0002-12-20». */
export const wholeYear = (text: string) => /^[1-9]\d{3}-/.test(text);
/** Когда это на часах системы; NaN — время пустое или ещё не дописано. */
export const inputMs = (text: string) => {
  const at = wholeYear(text) ? Date.parse(`${text}Z`) : NaN;
  return Number.isNaN(at) ? at : fromWall(at);
};
/** Часы системы полями Date: getDate(), getHours(). */
export const wallDate = (ms: number) => new Date(wallIso(ms));
/** Часы системы сейчас. */
export const wallNow = () => wallDate(Date.now());
/** Обратно: когда на часах системы столько. */
export const wallMs = (d: Date) => fromWall(d.getTime() - d.getTimezoneOffset() * 60_000);
/** На сколько часы системы отстают от UTC, мс. */
export const zoneOffset = (ms: number) => ms - wall(ms);
/** Сегодня: «2026-12-08». */
export const todayIso = () => localInput(Date.now()).slice(0, 10);
