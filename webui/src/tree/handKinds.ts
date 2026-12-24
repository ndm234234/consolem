import { isOf } from "../core/kinds/abilities";
import type { System } from "../core/kinds/system";
import { kindsUnder } from "../form/AddDialog";

// Виды и профили, у которых своя карточка; остальные показывает форма по схеме
const PROFILES = ["core.domain/1", "core.folder/1", "vms.server/1", "vms.archive/1", "vms.volume/1", "vms.camera/1"];
const MORE = ["vms.detector/1", "vms.edge/1", "vms.pos/1", "vms.input/1"];
export const SERVICES = new Set(["email", "sms", "export", "input.keyboard"]);
const KINDS = new Set([...SERVICES, "ipsrv", "channel", "mic", "sensor", "relay", "spk", "eventsrc", "storage"]);
const ACS = new Set(["acfa", "acfa_lock", "acfa_sensor", "acfa_fence"]);

export const isHand = (system: System, kind: string) =>
  KINDS.has(kind) || ACS.has(kind) || [...PROFILES, ...MORE].some((p) => isOf(system, kind, p));
// У этих объектов своя кнопка в карточке родителя: «Поток», «Создать поддетектор», «Добавить единицу»; скрипты создают в «Автоматизации»
const OWN_ADD = ["vms.stream/1", "vms.subdetector/1", "vms.acs/1", "vms.script/1"];
/** Виды, которых консоль не знает, а система создаёт под объектом знакомого вида. */
export const foreignUnder = (system: System, kind: string): string[] =>
  isHand(system, kind)
    ? kindsUnder(system, kind).filter((k) => !isHand(system, k) && !OWN_ADD.some((p) => isOf(system, k, p)))
    : [];
const PARTS = new Set(["channel", "mic", "sensor", "relay", "spk", "eventsrc", "storage"]);
/** Начинка устройства: из меню не удаляют. */
export const isDevicePart = (kind: string) => PARTS.has(kind);
export const isAcsUnit = (kind: string) => ACS.has(kind);
/** Без окна «Применить к другим»: места, хранилища, детектор. */
export const canCopySettings = (system: System, kind: string) =>
  ![...PROFILES.slice(0, 5), "vms.detector/1", "vms.edge/1"].some((p) => isOf(system, kind, p));
