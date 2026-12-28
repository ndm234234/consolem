import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useEffectEvent } from "react";
import { getExport } from "../../core/api/gen/contract";
import type { Export, StreamMessage } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { nav } from "../../core/nav/nav";
import { useLive } from "../../core/units/Live";
import {
  dropExport,
  EXPORTS,
  failedCameras,
  failedCode,
  failedWords,
  outcome,
  printReady,
  upsertExport,
} from "../../form/export/exports";
import { namesOf, namesQuery } from "../../form/RefField";
import { toast } from "../../ui/toasts";
import { useFileDownload } from "./useExports";

/** Ход выгрузок, какой бы раздел ни был открыт. Что на самом деле с заданием, знает GET. */
export function ExportWatch() {
  const t = useT();
  const client = useQueryClient();
  const system = useSystem();
  const { listen } = useLive();
  const download = useFileDownload();
  /** Камера одна — назвать её и причину. Камер много или имени нет — сказать, что файлов нет. */
  const failure = async (job: Export) => {
    const { total } = failedCameras(job);
    const uid = total === 1 && job.parts[0]?.uid;
    const x = uid && namesOf(await client.query(namesQuery(system, [uid])).catch(() => [])).get(uid);
    if (!x) return t("exp.failedAll", { n: total });
    const code = failedCode(job);
    return code ? t("exp.failedWhy", { x, why: t(`exp.code.${code}`) }) : t("exp.failedOne", { x });
  };
  const onMessage = useEffectEvent(async (m: StreamMessage) => {
    if (m.kind !== "exportJob" || m.entityId === undefined) return;
    if (m.type === "entity.deleted") {
      dropExport(client, m.entityId);
      return;
    }
    const job = await getExport(m.entityId);
    upsertExport(client, job);
    if (printReady(job) && job.files[0]) void download(job, job.files[0], true);
    if (m.type !== "export.finished" || nav.getState().place.app === "exp") return;
    // Отменил человек сам, говорить не о чем
    const said =
      job.state === "failed"
        ? await failure(job)
        : job.state !== "done"
          ? null
          : outcome(job) === "partly"
            ? t("exp.readyPartly", failedWords(job))
            : t("exp.ready", { x: job.files.map((f) => f.name).join(", ") });
    if (said !== null)
      toast(said, {
        label: t("exp.show"),
        run: () => {
          nav.getState().go({ app: "exp", job: job.id }, { link: true });
        },
      });
  });
  useEffect(
    () =>
      listen((m) => {
        // Задание могли удалить, пока мы читали; список перечитаем при следующем открытии
        onMessage(m).catch(() => client.invalidateQueries({ queryKey: EXPORTS }));
      }),
    [listen, client],
  );
  return null;
}
