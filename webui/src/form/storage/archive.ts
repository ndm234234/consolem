import type { Unit, UnitKindXArchive } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import type { MessageKey } from "../../core/i18n/languages";
import { useText } from "../../core/i18n/useText";
import type { System } from "../../core/kinds/system";
import { useSystem } from "../../core/kinds/SystemProvider";
import { isFailover } from "./failover";

export type ArchiveSpec = UnitKindXArchive;
// Вид, который ничего о себе не объявил
const UNKNOWN: ArchiveSpec = {
  serverRequired: false,
  encryption: false,
  check: false,
  address: "disk",
  recordModes: [],
  replicaSource: false,
  serverWide: false,
  archiveModes: [],
  admits: true,
};
/** Что умеет вид хранилища. */
export const archiveSpec = ({ kinds }: Pick<System, "kinds">, kind: string): ArchiveSpec =>
  kinds.get(kind)?.["x-archive"] ?? UNKNOWN;

/** Хранилище берёт новые записи: приём не закрыт, и это не временный архив резервного сервера — его ведёт сам сервер. */
export const takesNew = (archive: Pick<Unit, "properties" | "status">) =>
  archive.properties["admits"] !== false && !isFailover(archive);

/** Сюда можно направить запись. */
export const takesRecords = (system: Pick<System, "kinds">, archive: Unit) =>
  takesNew(archive) && archiveSpec(system, archive.kind).recordModes.length > 0;

/** Камеры сюда не пишут: хранилище копий. */
export const noCameras = (spec: ArchiveSpec) => !spec.recordModes.length && !spec.serverWide;
export const canEncrypt = (spec: ArchiveSpec, storage: unknown) =>
  spec.encryption && (spec.address === "bucket" || storage === "object");

export const PROVIDERS: Readonly<Record<string, string>> = {
  s3: "Amazon S3",
  s3c: "",
  minio: "MinIO",
  wasabi: "Wasabi",
  huawei: "Huawei Cloud",
  lyve: "Seagate Lyve Cloud",
  azure: "Microsoft Azure",
};

const KINDS: Readonly<Record<string, { label: MessageKey; about: MessageKey }>> = {
  "archive.local": { label: "stor.kind.local", about: "stor.about.local" },
  "archive.network": { label: "stor.kind.network", about: "stor.about.network" },
  "archive.cloud": { label: "stor.kind.cloud", about: "stor.about.cloud" },
  "archive.backup": { label: "stor.kind.backup", about: "stor.about.backup" },
  "archive.edge": { label: "stor.kind.edge", about: "stor.about.edge" },
  "archive.incidents": { label: "stor.kind.incidents", about: "stor.about.incidents" },
};
const ADDRESSES = { disk: "stor.about.disk", nas: "stor.about.nas", bucket: "stor.about.cloud" } as const;

/** Подписи вида хранилища. Вид плагина называет себя сам. */
export function useArchiveWords() {
  const t = useT();
  const text = useText();
  const system = useSystem();
  const kind = (code: string) => {
    const known = KINDS[code]?.label;
    return known ? t(known) : text(system.kinds.get(code)?.label) || code;
  };
  const provider = (code: unknown) => (typeof code === "string" && PROVIDERS[code]) || t("stor.provider.s3c");
  return {
    kind,
    provider,
    kindFull: (code: string, by: unknown) =>
      archiveSpec(system, code).address === "bucket" ? `${kind(code)} · ${provider(by)}` : kind(code),
    about: (code: string) => {
      const { address } = archiveSpec(system, code);
      const known = code === "archive.network" && address !== "nas" ? undefined : KINDS[code]?.about;
      return t(known ?? ADDRESSES[address]);
    },
  };
}
