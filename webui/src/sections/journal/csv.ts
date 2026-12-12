import { getExportJournalUrl, listJournal } from "../../core/api/gen/contract";
import type { ExportJournalParams, JournalEvent, ListJournalParams } from "../../core/api/gen/contract.schemas";
import { request } from "../../core/api/send";

const MAX = 50_000;

/** Excel делит столбцы так, как принято в его языке. */
export const separatorFor = (locale: string) => (locale.startsWith("ru") ? ";" : ",");

interface CsvFile {
  name: string;
  text: string;
  rows: number;
  /** Сервер выгрузил не всё: не ответили источники (заголовок X-Unavailable) */
  part: boolean;
}
/** Все события отбора: файл собирает сервер. */
export async function readCsv(p: ListJournalParams, tz: string, locale: string): Promise<CsvFile> {
  const lang = locale.startsWith("ru") ? "ru" : "en";
  const query = { ...p, tz, lang, delimiter: separatorFor(locale) } as ExportJournalParams;
  const res = await request("GET", getExportJournalUrl(query));
  const text = typeof res.body === "string" ? res.body : "";
  return {
    text,
    name: /filename="([^"]+)"/.exec(res.headers["content-disposition"] ?? "")?.[1] ?? "journal.csv",
    rows: Math.max(0, text.split("\r\n").length - 2),
    part: !!res.headers["x-unavailable"],
  };
}

/** Сервер файл не собирает: события отбора страницами; more — взяли не все. */
export async function readEvents(p: ListJournalParams, limit: number) {
  const events: JournalEvent[] = [];
  let cursor: string | undefined;
  let part = false;
  do {
    const page = await listJournal({ ...p, limit, ...(cursor && { cursor }) });
    events.push(...page.items);
    part ||= !!page.unavailable;
    cursor = page.nextCursor;
  } while (cursor && events.length < MAX);
  return { events: events.slice(0, MAX), more: cursor !== undefined || events.length > MAX, part };
}
