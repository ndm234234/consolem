import type { Capabilities, UnitKind } from "../api/gen/contract.schemas";
import { isRecord } from "../draft/draft";

interface Group {
  /** Без любой из этих операций группы нет */
  whole: string[];
  /** Операции группы: уходят вместе с ней */
  own: string[];
}
const EXPORT = ["createExport", "listExports", "getExport", "getExportReference"];
const DISCOVERY = ["startDiscovery", "getDiscovery", "stopDiscovery"];
const PTZ = ["putUnitPtz", "deleteUnitPtz"];
const TWO_FACTOR = ["createTwoFactorSecret", "enableTwoFactor", "disableTwoFactor"];
const SIGN_IN = ["getSignIn", "signIn", "continueSignIn", "signOut"];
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
  { whole: TWO_FACTOR, own: TWO_FACTOR },
  { whole: SIGN_IN, own: [...SIGN_IN, "probeSignIn"] },
  { whole: ["getUnitTimeline"], own: ["getUnitPlayback", "getUnitRecordingDays", "fetchUnitArchive"] },
  {
    whole: ["getAccess", "listAccessUsers", "listRoleObjects"],
    own: ["getAccess", "listRoleObjects", "applyAccess", "listAccessHistory", "listAccessCellHistory"],
  },
  // С 0.108.0: вход в домены (группа описана с 0.100.0)
  { whole: SIGN_IN, own: [...SIGN_IN, "probeSignIn"] },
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

// Свойства, которые сервер принимает только с возможностью (Feature): без неё он отвечает 422 NOT_SUPPORTED
const FEATURE_FIELDS = [
  { feature: "archiveEncryption", profile: "vms.archive/1", fields: ["encrypted"] },
  { feature: "serverRoles", profile: "vms.server/1", fields: ["role"] },
  { feature: "serverNetwork", profile: "vms.server/1", fields: ["netmask", "gateway", "dns"] },
];

/** Описание вида без свойств, которых система не объявила: их нет ни в карточке, ни в «Все параметры», ни в копировании. */
export function declaredKind(kind: UnitKind, features: ReadonlySet<string>): UnitKind {
  const properties = kind.schema["properties"];
  const absent = new Set(
    FEATURE_FIELDS.filter((x) => !features.has(x.feature) && kind.implements?.includes(x.profile)).flatMap(
      (x) => x.fields,
    ),
  );
  if (!absent.size || !isRecord(properties)) return kind;
  const left = Object.fromEntries(Object.entries(properties).filter(([name]) => !absent.has(name)));
  return { ...kind, schema: { ...kind.schema, properties: left } };
}
