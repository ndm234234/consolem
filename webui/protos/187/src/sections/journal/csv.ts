import { getExportJournalUrl, listJournal } from "../../core/api/gen/contract";
import type { ExportJournalParams, JournalEvent, ListJournalParams } from "../../core/api/gen/contract.schemas";
import { request } from "../../core/api/send";
import { unquoteFormula } from "../../ui/csv";

/** Больше событий консоль сама не собирает. */
export const MAX = 50_000;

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
export async function readCsv(p: ListJournalParams, tz: string, locale: string, signal: AbortSignal): Promise<CsvFile> {
  const lang = locale.startsWith("ru") ? "ru" : "en";
  const query = { ...p, tz, lang, delimiter: separatorFor(locale) } as ExportJournalParams;
  const res = await request("GET", getExportJournalUrl(query), undefined, undefined, signal);
  const text = typeof res.body === "string" ? res.body : "";
  return {
    text,
    name: /filename="([^"]+)"/.exec(res.headers["content-disposition"] ?? "")?.[1] ?? "journal.csv",
    rows: Math.max(0, text.split("\r\n").length - 2),
    part: !!res.headers["x-unavailable"],
  };
}

/** Сервер файл не собирает: события отбора страницами; more — взяли не все. */
export async function readEvents(p: ListJournalParams, limit: number, signal: AbortSignal) {
  const events: JournalEvent[] = [];
  let cursor: string | undefined;
  let part = false;
  do {
    const page = await listJournal({ ...p, limit, ...(cursor && { cursor }) }, { signal });
    events.push(...page.items);
    part ||= !!page.unavailable;
    cursor = page.nextCursor;
  } while (cursor && events.length < MAX);
  return { events: events.slice(0, MAX), more: cursor !== undefined || events.length > MAX, part };
}

/** Готовый CSV → строки таблицы: из них собираем TXT и части. */
export function tableOf(text: string, separator: string): string[][] {
  const rows: string[][] = [[]];
  let cell = "";
  let quoted = false;
  const body = text.replace(/^\ufeff/, "").replace(/\r\n$/, "");
  for (let i = 0; i < body.length; i++) {
    const c = body.charAt(i);
    if (quoted) {
      if (c !== '"') cell += c;
      else if (body[i + 1] === '"') cell += body.charAt(i++);
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === separator) {
      rows.at(-1)?.push(cell);
      cell = "";
    } else if (c === "\n") {
      rows.at(-1)?.push(cell);
      cell = "";
      rows.push([]);
    } else if (c !== "\r") cell += c;
  }
  rows.at(-1)?.push(cell);
  return rows;
}

/** Текст для чтения: столбцы делит табуляция, событие — одна строка. */
export const textOf = (rows: readonly (readonly string[])[]) =>
  rows.map((r) => r.map((v) => unquoteFormula(v).replace(/\s+/g, " ")).join("\t")).join("\r\n");
