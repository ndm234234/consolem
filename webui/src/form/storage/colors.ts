import type { Unit } from "../../core/api/gen/contract.schemas";
import type { MessageKey } from "../../core/i18n/languages";
import type { System } from "../../core/kinds/system";
import { asFields } from "../schema";

/** Цвета хранилищ: данные, а не токены дизайн-системы. Порядок задаёт, какой цвет получит новое хранилище. */
export const PALETTE = [
  "#4C8DFF",
  "#22B07D",
  "#F2A93B",
  "#E5484D",
  "#A56EFF",
  "#17B8C4",
  "#F0719B",
  "#8DA63A",
] as const;

const NAMES: Readonly<Record<(typeof PALETTE)[number], MessageKey>> = {
  "#4C8DFF": "arc.palette.blue",
  "#22B07D": "arc.palette.green",
  "#F2A93B": "arc.palette.orange",
  "#E5484D": "arc.palette.red",
  "#A56EFF": "arc.palette.purple",
  "#17B8C4": "arc.palette.teal",
  "#F0719B": "arc.palette.pink",
  "#8DA63A": "arc.palette.olive",
};

const HEX = /^#[0-9A-Fa-f]{6}$/;
/** Цвет хранилища в одном виде (#RRGGBB, заглавные); нет цвета или запись не цвет — null. */
export const colorOf = (value: unknown): string | null =>
  typeof value === "string" && HEX.test(value) ? value.toUpperCase() : null;

/** Название цвета из палитры; чужому цвету название не нужно: консоль называет его кодом. */
export function paletteName(color: string): MessageKey | null {
  const key = PALETTE.find((c) => c === color);
  return key ? NAMES[key] : null;
}

/** Цвет самого хранилища. */
export const colorOfArchive = (archive: Pick<Unit, "properties">) => colorOf(archive.properties["color"]);

/** Первый цвет палитры, которого нет среди занятых; заняты все — первый. */
export function freeColor(taken: readonly unknown[]): string {
  const busy = new Set(taken.map(colorOf));
  return PALETTE.find((c) => !busy.has(c)) ?? PALETTE[0];
}

/** Вид объявил поле «Цвет»: нет поля — цвета нет ни в форме, ни в запросах. */
export const hasColorField = ({ kinds }: Pick<System, "kinds">, kind: string) =>
  "color" in (asFields(kinds.get(kind)?.schema).properties ?? {});
