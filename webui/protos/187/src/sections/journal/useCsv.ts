import { useMutation } from "@tanstack/react-query";
import { useIntl } from "react-intl";
import type { JournalEvent } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { unitsByIds } from "../../core/units/lists";
import { csv, saveCsv } from "../../ui/csv";
import { saveFile } from "../../ui/saveFile";
import { toast } from "../../ui/toasts";
import { readCsv, readEvents, separatorFor, tableOf, textOf } from "./csv";
import { useParams } from "./queries";
import { eventTime, useTime } from "./useTime";
import { levelOf, useNames } from "./words";

export type ExportFormat = "csv" | "txt";
export interface ExportChoice {
  format: ExportFormat;
  /** Без расширения */
  name: string;
  /** Событий в одном файле; 0 — все */
  size: number;
  signal: AbortSignal;
}

/** Экспорт отбора: таблицу собирает сервер, а не умеет — консоль, из тех же столбцов. TXT и части — из той же таблицы. */
export function useCsv() {
  const t = useT();
  const { locale } = useIntl();
  const { can, limits } = useSystem();
  const problem = useProblemText();
  const time = useTime();
  const names = useNames();
  const p = useParams();

  const row = (e: JournalEvent, objects: ReadonlyMap<string, string>) => {
    const { ip = "", change } = e.fields ?? {};
    return [
      e.id,
      time.iso(eventTime(e)),
      time.iso(Date.parse(e.at)),
      names.level(levelOf(e)),
      e.kind ?? "",
      names.title(e),
      e.deviceId ? (objects.get(e.deviceId) ?? t("log.deleted")) : "",
      e.deviceId ?? "",
      e.actor ? names.actor(e.actor) : "",
      ip,
      change ? `${change.field}: ${change.before} → ${change.after}` : "",
      e.text,
    ];
  };
  const collect = async (signal: AbortSignal) => {
    const { events, more, part } = await readEvents(p, limits.pageMax, signal);
    const ids = [...new Set(events.flatMap((e) => e.deviceId ?? []))];
    const objects = new Map((await unitsByIds(ids, limits.idsMax)).map((u) => [u.uid, u.name]));
    // Имена читают без signal: остановили в это время — файла нет
    signal.throwIfAborted();
    const head = [
      "ID",
      t("log.csv.happened"),
      t("log.recorded"),
      t("log.csv.level"),
      t("log.csv.code"),
      t("log.event"),
      t("log.object"),
      t("log.csv.objectId"),
      t("log.who"),
      t("log.csv.ip"),
      t("log.csv.change"),
      t("log.text2"),
    ];
    const text = csv([head, ...events.map((e) => row(e, objects))], separatorFor(locale));
    return { text, rows: events.length, more, part };
  };
  return useMutation({
    mutationFn: async ({ format, name, size, signal }: ExportChoice) => {
      const { text, rows, part, more } = can("exportJournal")
        ? { ...(await readCsv(p, time.timeZone, locale, signal)), more: false }
        : await collect(signal);
      if (format === "csv" && !size) return { files: [{ name: `${name}.csv`, text }], rows, part, more };
      const separator = separatorFor(locale);
      const [head = [], ...body] = tableOf(text, separator);
      const parts = size ? Array.from({ length: Math.ceil(body.length / size) }, (_, i) => i) : [0];
      const files = parts.map((i) => {
        const table = [head, ...(size ? body.slice(i * size, (i + 1) * size) : body)];
        return {
          name: `${name}${parts.length > 1 ? `-${i + 1}` : ""}.${format}`,
          text: format === "csv" ? csv(table, separator) : textOf(table),
        };
      });
      return { files, rows, part, more };
    },
    onSuccess: ({ files, rows, more, part }, { format }) => {
      for (const { name, text } of files) {
        if (format === "csv") saveCsv(name, text);
        else saveFile(name, `\ufeff${text}`, "text/plain;charset=utf-8");
      }
      const a = files[0]?.name ?? "";
      const b = files.at(-1)?.name ?? "";
      const k = files.length;
      if (k > 1) toast(t(more ? "log.x.cutMany" : part ? "log.x.partMany" : "log.x.doneMany", { n: rows, k, a, b }));
      else toast(t(more ? "log.csvCut" : part ? "log.csvPart" : "log.csvDone", { n: rows, f: a }));
    },
    onError: (e, { signal }) => {
      toast(signal.aborted ? t("log.x.stopped") : problem(e));
    },
  });
}
