import type { Unit } from "../../core/api/gen/contract.schemas";

/** Состояние строки таблицы «Источники». */
export type SourceState =
  "ok" | "noCalibration" | "notSelected" | "noDetector" | "noCamera" | "offMap" | "noRecog" | "gone" | "wait" | "fail";

export interface SourceRow {
  key: string;
  map: Unit | null;
  camera: string | null;
  detector: string | null;
  /** uid детектора: у строки есть галочка */
  detectorId: string | null;
  on: boolean;
  state: SourceState;
  /** Источник вне правил (не на картах или без распознавания): его можно только убрать */
  other: boolean;
}

const FACE = new Set(["faceVA", "faceTV", "faceVL"]);
/** Распознавание включено: нейротрекер — «Поиск похожих», детектор лиц — «Биометрические данные» (нет поля — да). */
export function recognizes(p: Unit["properties"]): boolean {
  const kind = p["analyticsKind"];
  if (kind === "neural") return p["similarSearch"] === true;
  return typeof kind === "string" && FACE.has(kind) && p["biometricData"] !== false;
}

export interface MapCamera {
  camera: string;
  calibrated: boolean;
}
export function camerasOf(map: Unit): MapCamera[] {
  const list = map.properties["cameras"];
  if (!Array.isArray(list)) return [];
  return list.flatMap((c: unknown) => {
    if (typeof c !== "object" || c === null) return [];
    const { camera, calibrated } = c as Record<string, unknown>;
    return typeof camera === "string" ? [{ camera, calibrated: calibrated === true }] : [];
  });
}

export interface Known {
  /** Камеры по uid; undefined — читаются, null — не прочитались */
  camera: (uid: string) => Unit | null | undefined;
  /** Детекторы камеры; undefined — читаются */
  detectorsOf: (camera: string) => readonly Unit[] | undefined;
  /** Детектор по uid; undefined — читается, null — его нет на сервере */
  detector: (uid: string) => Unit | null | undefined;
}

/**
 * Строки таблицы, как в старой (trkRows): по выбранным картам — камеры и их детекторы с распознаванием;
 * внизу — источники вне карт и без распознавания.
 */
export function sourceRows(maps: readonly Unit[], sources: readonly string[], known: Known): SourceRow[] {
  const on = new Set(sources);
  const rows: SourceRow[] = [];
  const seen = new Set<string>();
  const empty = { camera: null, detector: null, detectorId: null, on: false, other: false };
  for (const map of maps) {
    const cams = camerasOf(map);
    if (!cams.length) rows.push({ ...empty, key: map.uid, map, state: "noCamera" });
    for (const { camera: id, calibrated } of cams) {
      const camera = known.camera(id);
      const dets = known.detectorsOf(id);
      if (camera === undefined || camera === null || dets === undefined) {
        rows.push({ ...empty, key: `${map.uid}/${id}`, map, state: camera === null ? "fail" : "wait" });
        continue;
      }
      const recog = dets.filter((d) => recognizes(d.properties));
      if (!recog.length) {
        rows.push({ ...empty, key: `${map.uid}/${id}`, map, camera: camera.name, state: "noDetector" });
        continue;
      }
      for (const d of recog) {
        seen.add(d.uid);
        const picked = on.has(d.uid);
        rows.push({
          key: `${map.uid}/${id}/${d.uid}`,
          map,
          camera: camera.name,
          detector: d.name,
          detectorId: d.uid,
          on: picked,
          other: false,
          state: picked ? (calibrated ? "ok" : "noCalibration") : "notSelected",
        });
      }
    }
  }
  for (const uid of sources) {
    if (seen.has(uid)) continue;
    const base = { key: `other/${uid}`, detectorId: uid, on: true, other: true };
    const d = known.detector(uid);
    if (d === null) {
      rows.push({ ...base, map: null, camera: null, detector: null, state: "gone" });
      continue;
    }
    const camera = d?.parentId ? known.camera(d.parentId) : undefined;
    if (!d || !camera) {
      rows.push({ ...base, map: null, camera: null, detector: null, state: "wait" });
      continue;
    }
    const map = maps.find((m) => camerasOf(m).some((c) => c.camera === camera.uid)) ?? null;
    rows.push({ ...base, map, camera: camera.name, detector: d.name, state: map ? "noRecog" : "offMap" });
  }
  return rows;
}

/** Карту сняли: источники, камер которых нет на оставшихся картах, уходят. Камеру не знаем — источник остаётся. */
export function keptSources(
  sources: readonly string[],
  maps: readonly Unit[],
  cameraOf: (detector: string) => string | undefined,
): string[] {
  const keep = new Set(maps.flatMap((m) => camerasOf(m).map((c) => c.camera)));
  return sources.filter((uid) => {
    const camera = cameraOf(uid);
    return camera === undefined || keep.has(camera);
  });
}
