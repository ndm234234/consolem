// ── События, на которые мастер создаёт правила (прототип 158, старая dcEvsAvail, dcEvsOn) ──
import type { Values } from "../family";

// Поле детектора сужает его до одного события: «Что искать» у дыма и огня, «Что слушать» у звука
const NARROW: Readonly<Record<string, (values: Values) => unknown>> = {
  fireSmoke: (v) => v["fireTarget"],
  audio: (v) => (typeof v["soundEvent"] === "string" ? `audio.${v["soundEvent"]}` : undefined),
};

/** События, которые может поднять детектор с этими свойствами: выбранное поле оставляет одно. */
export function offeredOf<E extends { event: string }>(list: readonly E[], values: Values): E[] {
  const kind = values["analyticsKind"];
  const narrow = NARROW[typeof kind === "string" ? kind : ""];
  const code = narrow?.(values);
  const one = list.filter((e) => e.event === code);
  return one.length ? one : [...list];
}

/** Отмеченные события. Без выбора — главное: первое в x-events вида. Сняли все — пусто: правило ждёт выбора. */
export function pickedOf<E extends { event: string }>(offered: readonly E[], pick: readonly string[] | undefined): E[] {
  if (offered.length < 2) return [...offered];
  if (pick && !pick.length) return [];
  const on = offered.filter((e) => pick?.includes(e.event));
  return on.length ? on : offered.slice(0, 1);
}

/** Флажок события: новый выбор. */
export function togglePick(picked: readonly { event: string }[], code: string, on: boolean): string[] {
  const now = picked.map((e) => e.event);
  return on ? [...now.filter((c) => c !== code), code] : now.filter((c) => c !== code);
}
