import { useQueryClient } from "@tanstack/react-query";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { unitsByIds, unitsQuery } from "../../../core/units/lists";
import { useSaveTable } from "../../../tree/contents/useSaveTable";
import { toast } from "../../../ui/toasts";
import { columnsOf, preOf, type CameraLine } from "../archiveCameras";
import { str } from "../volume";
import type { CameraTable } from "./useCameraTable";

/** Запись камер сервера файлом CSV: столбцы таблицы. */
export function useSaveCameras(place: Unit, table: CameraTable, targets: readonly string[]) {
  const t = useT();
  const client = useQueryClient();
  const { limits } = useSystem();
  const problemText = useProblemText();
  const save = useSaveTable(place.name);

  return async (lines: readonly CameraLine[]) => {
    try {
      const where = place.domainId ? { domainId: place.domainId } : {};
      const streams = await client.query(unitsQuery({ implements: "vms.stream/1", ...where }));
      const writes = ({ rows }: CameraLine) => [
        ...new Set(rows.flatMap((r) => (r.recordMode === "none" ? [] : r.archiveId))),
      ];
      const owners = lines.flatMap(writes).flatMap((id) => table.archive(id)?.parentId ?? []);
      const servers = new Map(
        (await unitsByIds([...new Set(owners)], limits.idsMax)).map(({ uid, name }) => [uid, name]),
      );
      const recordText = (line: CameraLine) => {
        const ids = writes(line);
        const here = ids.find((id) => targets.includes(id));
        const archive = table.archive(here ?? ids[0] ?? "");
        if (!archive) return t("acam.filter.free");
        if (here !== undefined) return t("acam.csv.here", { name: archive.name });
        const at = [archive.name, servers.get(archive.parentId ?? "")].filter(Boolean).join(" · ");
        return ids.length > 1 ? `${at} +${ids.length - 1}` : at;
      };
      const streamText = ({ unit, row }: CameraLine) => {
        const own = streams.filter((s) => s.parentId === unit.uid);
        const id = row?.stream ?? "main";
        return own.find((s) => s.properties["streamId"] === id)?.name ?? row?.stream ?? own[0]?.name ?? "";
      };
      // «Архив тревог»: пусто — камера не пишет никуда
      const alarmCell = (line: CameraLine): string[] => {
        if (!table.alarm) return [];
        const text = table.alarmText(line);
        return [text === null ? "" : text || t("rec.alarm.main")];
      };
      const cells = (line: CameraLine): string[] => {
        const { unit, row } = line;
        const { retentionDays } = table.archive(line.archiveId)?.properties ?? {};
        const step = parseInt(str(row?.decimation), 10);
        if (!row) return [unit.name, recordText(line), "", "", "", t("acam.allFrames"), "", ...alarmCell(line)];
        return [
          unit.name,
          recordText(line),
          streamText(line),
          String(preOf(line) ?? ""),
          String(row.retentionDays ?? Number(retentionDays ?? 0)),
          row.decimation === "keyframes"
            ? t("acam.keyframes")
            : step
              ? t("acam.frameEvery", { n: step })
              : t("acam.allFrames"),
          String(row.now.depthDays ?? ""),
          ...alarmCell(line),
        ];
      };
      save(
        columnsOf(table.alarm).map((by) => t(`acam.col.${by}`)),
        lines.map(cells),
      );
    } catch (e) {
      toast(problemText(e));
    }
  };
}
