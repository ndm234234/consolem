import type { Capabilities } from "../api/gen/contract.schemas";

interface Group {
  /** Без любой из этих операций группы нет */
  whole: string[];
  /** Операции группы: уходят вместе с ней */
  own: string[];
}
const EXPORT = ["createExport", "listExports", "getExport", "getExportReference"];
const DISCOVERY = ["startDiscovery", "getDiscovery", "stopDiscovery"];
const PTZ = ["putUnitPtz", "deleteUnitPtz"];
const ARCHIVE = ["getUnitTimeline", "getUnitPlayback"];
// Группы объявляют целиком или никак: api/BACKEND.md, «Группы возможностей». Те же — в tests/api-read.js
const GROUPS: Group[] = [
  {
    whole: ["listRules", "getModes", "getModeCurrent"],
    own: ["getModes", "getModeCurrent", "putModes", "setModeCurrent"],
  },
  { whole: ["listSchedules"], own: ["createSchedule", "getSchedule", "putSchedule", "deleteSchedule"] },
  { whole: ["listDayGroups"], own: ["createDayGroup", "getDayGroup", "putDayGroup", "deleteDayGroup"] },
  {
    whole: EXPORT,
    own: [
      ...EXPORT,
      "checkExport",
      "cancelExport",
      "retryExport",
      "deleteExport",
      "getExportFileLink",
      "getExportGrant",
    ],
  },
  { whole: DISCOVERY, own: DISCOVERY },
  { whole: PTZ, own: PTZ },
  { whole: ARCHIVE, own: [...ARCHIVE, "getUnitRecordingDays", "fetchUnitArchive"] },
  {
    whole: ["getAccess", "listAccessUsers", "listRoleObjects"],
    own: ["getAccess", "listRoleObjects", "applyAccess", "listAccessHistory", "listAccessCellHistory"],
  },
];

/** Что система объявила. Неполная группа — необъявленная: экраны спрашивают одну операцию и не видят половины. */
export function declaredBy(capabilities: Pick<Capabilities, "operations" | "features">) {
  const operations = new Set<string>(capabilities.operations);
  const features = new Set<string>(capabilities.features);
  for (const { whole, own } of GROUPS)
    if (!whole.every((op) => operations.has(op))) for (const op of own) operations.delete(op);
  if (!features.has("assist") || !operations.has("assistTurn")) {
    features.delete("assist");
    operations.delete("assistTurn");
  }
  return { operations, features };
}
