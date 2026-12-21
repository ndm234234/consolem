import { useT } from "../../../core/i18n/I18n";
import type { MessageKey } from "../../../core/i18n/languages";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { archiveSpec, canEncrypt, useArchiveWords } from "../archive";
import { freeColor, hasColorField } from "../colors";
import { useStorages } from "../useVolumes";
import { volumeName, type VolumePlace } from "../volume";
import { volumeKind } from "../VolumeDialog";
import { useNewVolume } from "../VolumeForm";
import { editArchive, needsKey, type ArchiveDraft } from "./draft";
import { archiveKinds } from "./openNewArchive";

/** «Новое хранилище»: что набрано, что получится и что мешает. */
export function useArchiveForm(form: ArchiveDraft) {
  const t = useT();
  const system = useSystem();
  const words = useArchiveWords();
  const { kind, domainId } = form;
  const spec = archiveSpec(system, kind);
  const onBucket = spec.address === "bucket";
  const provider = onBucket ? form.provider : null;
  const object = onBucket || form.storage === "object";
  const serverId = form.serverId || null;
  const local = kind === "archive.local";
  const placeholder = onBucket ? words.provider(form.provider) : local ? t("anew.name.placeholder") : words.kind(kind);
  const name =
    form.name.trim() ||
    (onBucket
      ? t("anew.name.bucket", { provider: words.provider(form.provider) })
      : spec.address === "nas"
        ? t("anew.name.network")
        : local
          ? t("anew.title")
          : words.kind(kind));
  const volumePlace: VolumePlace = {
    address: spec.address,
    provider,
    object,
    serverId,
    domainId,
    kind,
    archiveId: null,
    // Папка и файл тома
    name: "Axxon",
    encrypted: form.encrypted,
  };
  const { archives } = useStorages(domainId);
  const volume = useNewVolume(volumePlace, [], form.volume);
  // Цвет предлагает консоль: первый из палитры, которого нет у хранилищ этого сервера (сетевые хранилища — у домена)
  const colored = hasColorField(system, kind);
  const color =
    form.color !== undefined
      ? form.color
      : freeColor(archives.filter((a) => a.parentId === serverId).map((a) => a.properties["color"]));
  const mayEncrypt = canEncrypt(spec, form.storage);
  const encrypted = form.encrypted && mayEncrypt;
  const mode = form.mode ?? spec.archiveModeDefault ?? "";
  const kindProblem: MessageKey | null =
    !serverId && spec.serverRequired
      ? "anew.block.server"
      : spec.serverWide && archives.some((a) => a.kind === kind && a.parentId === serverId)
        ? "anew.block.one"
        : null;
  const keyProblem: MessageKey | null = needsKey(form) && spec.address !== "disk" ? "anew.block.key" : null;

  return {
    form,
    set: editArchive,
    kinds: archiveKinds(system),
    spec,
    domainId,
    serverId,
    provider,
    placeholder,
    name,
    mode,
    encrypted,
    mayEncrypt,
    colored,
    color,
    volumePlace,
    volume,
    /** Диски — у сервера: без него том не выбрать */
    needServer: spec.address === "disk" && !serverId,
    problem: { kind: kindProblem, volume: volume.problem ?? keyProblem },
    /** Тело создания */
    item: () => ({
      kind,
      name,
      properties: {
        storage: object ? "object" : "block",
        encrypted,
        retentionDays: form.days,
        provider,
        ...(colored && color !== null && { color }),
        ...(spec.archiveModes.length > 0 && mode && { recordMode: mode }),
      },
      children: [
        {
          kind: volumeKind(system, kind) ?? "volume",
          name: volumeName(volumePlace, volume.properties ?? {}),
          properties: { ...volume.properties },
        },
      ],
      ...(serverId ? { parentId: serverId } : domainId !== null && { domainId }),
    }),
  };
}
export type ArchiveForm = ReturnType<typeof useArchiveForm>;
