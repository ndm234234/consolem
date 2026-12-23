import { same } from "../values";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import type { FieldSchema } from "../../../form/schema";

/** Прямоугольник в процентах листа; у области знака — в процентах кадра. */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
export const BLOCKS = ["comment", "frame", "time"] as const;
export const BOXES = [...BLOCKS, "watermark"] as const;
type Block = (typeof BLOCKS)[number];
export type BoxId = (typeof BOXES)[number];
export const FILES = ["backgroundFileId", "watermarkFileId"] as const;
export type FileField = (typeof FILES)[number];

/** Свойство домена export. */
export interface Template {
  orientation: string;
  font: string;
  fontStyle: string;
  fontSize: number;
  color: string;
  backgroundFileId: string | null;
  watermarkFileId: string | null;
  watermarkOpacity: number;
  watermarkArea: Box;
  blocks: Record<Block, Box>;
}

// Профиль vms.domain.export/1 версии 1.0 мест блоков не называет: образец ставит их, как версия 1.1
const BLOCKS_1_0: Template["blocks"] = {
  comment: { left: 6, top: 5, right: 94, bottom: 14 },
  frame: { left: 6, top: 17, right: 94, bottom: 82 },
  time: { left: 6, top: 85, right: 60, bottom: 92 },
};
const EMPTY: Template = {
  orientation: "portrait",
  font: "",
  fontStyle: "regular",
  fontSize: 8,
  color: "#000000",
  backgroundFileId: null,
  watermarkFileId: null,
  watermarkOpacity: 0,
  watermarkArea: { left: 0, top: 0, right: 100, bottom: 100 },
  blocks: BLOCKS_1_0,
};

/** Шаблон, как он объявлен видом: умолчания полей. */
export function initialTemplate(schema: FieldSchema | undefined): Template {
  const declared = Object.fromEntries(
    Object.entries(schema?.properties ?? {}).flatMap(([key, s]) =>
      s.default === undefined ? [] : [[key, s.default] as const],
    ),
  ) as Partial<Template>;
  return { ...EMPTY, ...declared, blocks: { ...BLOCKS_1_0, ...declared.blocks } };
}
export function templateOf(unit: Unit, initial: Template): Template {
  const saved = (unit.properties["export"] ?? {}) as Partial<Template>;
  return { ...initial, ...saved, blocks: { ...initial.blocks, ...saved.blocks } };
}

export const boxOf = (t: Template, id: BoxId) => (id === "watermark" ? t.watermarkArea : t.blocks[id]);
export const withBox = (t: Template, id: BoxId, box: Box): Template =>
  id === "watermark" ? { ...t, watermarkArea: box } : { ...t, blocks: { ...t.blocks, [id]: box } };

export type Change = Exclude<keyof Template, "blocks"> | Block;
/** Что изменено. */
export function changes(before: Template, after: Template): Change[] {
  const fields = Object.keys(EMPTY) as (keyof Template)[];
  return fields.flatMap((f): Change[] => {
    if (f === "blocks") return BLOCKS.filter((b) => !same(before.blocks[b], after.blocks[b]));
    return same(before[f], after[f]) ? [] : [f];
  });
}

/** Что тянут: уголок или весь блок. */
export type Handle = "nw" | "ne" | "sw" | "se" | null;
export const HANDLES = ["nw", "ne", "sw", "se"] as const;
const MIN = 2;
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

export function moved(b: Box, handle: Handle, dx: number, dy: number): Box {
  if (!handle) {
    const x = clamp(dx, -b.left, 100 - b.right);
    const y = clamp(dy, -b.top, 100 - b.bottom);
    return { left: b.left + x, right: b.right + x, top: b.top + y, bottom: b.bottom + y };
  }
  const west = handle.endsWith("w");
  const north = handle.startsWith("n");
  return {
    left: west ? clamp(b.left + dx, 0, b.right - MIN) : b.left,
    right: west ? b.right : clamp(b.right + dx, b.left + MIN, 100),
    top: north ? clamp(b.top + dy, 0, b.bottom - MIN) : b.top,
    bottom: north ? b.bottom : clamp(b.bottom + dy, b.top + MIN, 100),
  };
}
export const isBox = (b: Box) =>
  Object.values(b).every((n: number) => Number.isInteger(n) && n >= 0 && n <= 100) &&
  b.left < b.right &&
  b.top < b.bottom;
