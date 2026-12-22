import { useMutation } from "@tanstack/react-query";
import { useIntl } from "react-intl";
import type { JournalEvent } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { unitsByIds } from "../../core/units/lists";
import { csv, saveCsv } from "../../ui/csv";
import { toast } from "../../ui/toasts";
import { readCsv, readEvents, separatorFor } from "./csv";
import { useParams } from "./queries";
import { eventTime, useTime } from "./useTime";
import { levelOf, useNames } from "./words";

/** «Экспорт CSV»: файл собирает сервер, а не умеет — консоль, из тех же столбцов. */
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
  const collect = async () => {
    const { events, more, part } = await readEvents(p, limits.pageMax);
    const ids = [...new Set(events.flatMap((e) => e.deviceId ?? []))];
    const objects = new Map((await unitsByIds(ids, limits.idsMax)).map((u) => [u.uid, u.name]));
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
    const stamp = time.iso(Date.now()).slice(0, 16).replace(/[-:]/g, "").replace("T", "-");
    return { name: `journal-${stamp}.csv`, text, rows: events.length, more, part };
  };
  return useMutation({
    mutationFn: async () =>
      can("exportJournal") ? { ...(await readCsv(p, time.timeZone, locale)), more: false } : collect(),
    onSuccess: ({ name, text, rows, more, part }) => {
      saveCsv(name, text);
      toast(t(more ? "log.csvCut" : part ? "log.csvPart" : "log.csvDone", { n: rows, f: name }));
    },
    onError: (e) => {
      toast(problem(e));
    },
  });
}
