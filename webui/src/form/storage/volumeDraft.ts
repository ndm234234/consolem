import type { FoundVolume, VolumeProps } from "./volume";

/** Новый том в окне: что уже выбрал человек. */
export interface VolumeDraft {
  source: "new" | "found";
  /** Набранное поверх места по умолчанию */
  edits: VolumeProps;
  /** Где искать том с записями */
  path: string;
  found: FoundVolume | null;
}
export const NEW_VOLUME: VolumeDraft = { source: "new", edits: {}, path: "", found: null };
