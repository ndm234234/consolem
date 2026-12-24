import { isIcon, type IconName } from "./Icon";

// Код значка вида (UnitKind.icon) или группы дерева → рисунок
const ICONS: Record<string, IconName> = {
  domain: "house",
  server: "server",
  unalloc: "server",
  camera: "cctv",
  ipsrv: "hard-drive",
  channel: "monitor-play",
  mic: "mic",
  sensor: "radar",
  relay: "toggle-left",
  spk: "volume-2",
  det: "scan-eye",
  eventsrc: "radio",
  acfa: "shield",
  acfa_sensor: "siren",
  acfa_lock: "lock",
  acfa_fence: "fence",
  export: "download",
  svcs: "layout-grid",
  email: "mail",
  sms: "message-square",
  storage: "database",
  archive: "database",
  asnet: "network",
  asdisk: "hard-drive",
  asinc: "archive",
  norec: "database",
  vol: "volume",
  nofolder: "folder",
  gpu: "cpu",
  plugin: "puzzle",
  script: "file-code",
};
/** Рисунок по коду значка; незнакомый код — null. */
export function kindIcon(code: string | undefined): IconName | null {
  if (!code) return null;
  return ICONS[code] ?? (isIcon(code) ? code : null);
}
