import { archiveSpec } from "../../form/storage/archive";
import { replicationOf, type FrameSkip, type Replication } from "../../form/storage/edge";
import { useEdits } from "../../form/storage/useEdits";
import type { EdgeDevice } from "../../form/storage/useEdgeDevices";
import { useStorages } from "../../form/storage/useVolumes";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";

/** Настройка репликации с черновиком. */
export function useReplication({ edge, owner }: EdgeDevice) {
  const system = useSystem();
  const edits = useEdits(edge);
  const { archives } = useStorages(edge.domainId ?? null);
  const raw = edits.get("replication") as Record<string, unknown> | undefined;
  const saved = edge.properties["replication"] as Record<string, unknown> | undefined;
  const { serverId } = owner.properties;
  return {
    value: replicationOf(raw),
    editable: edits.can("replication"),
    archiveName: (id: string | null) => archives.find((a) => a.uid === id)?.name ?? "—",
    /** Куда забирать: сначала хранилища своего сервера, потом сетевые */
    targets: archives
      .filter(
        (a) =>
          archiveSpec(system, a.kind).recordModes.length > 0 &&
          a.properties["admits"] !== false &&
          (!serverId || a.parentId === serverId || a.parentId === null),
      )
      .toSorted((a, b) => Number(a.parentId === null) - Number(b.parentId === null)),
    set: ({ all, frameSkip, excluded, ...rest }: Partial<Replication>) => {
      const next: Record<string, unknown> = {
        ...raw,
        ...rest,
        ...(all !== undefined && { mode: all ? "all" : "off" }),
        ...(excluded && { excludedCameras: excluded }),
        ...(frameSkip && { frameSkip }),
      };
      // «Все кадры» там, где поля нет, — не правка
      if (next["frameSkip"] === "none" && saved?.["frameSkip"] === undefined) delete next["frameSkip"];
      edits.set("replication", next);
    },
  };
}
export type ReplicationEdits = ReturnType<typeof useReplication>;

export function useFramesText() {
  const t = useT();
  return (skip: FrameSkip) =>
    skip === "none" || skip === "keyframes" ? t(`edge.frames.${skip}`) : t("edge.frames.every", { n: skip });
}
