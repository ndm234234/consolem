import type { QueryClient } from "@tanstack/react-query";
import type { Export, ExportPart } from "../../core/api/gen/contract.schemas";

export const EXPORTS = ["exports"];
// «Печать»: готовый файл этих заданий надо открыть
const printing = new Set<string>();

export const isRunning = ({ state }: Export) => state === "queued" || state === "running";

/** Сколько камер задания не вышли: у камеры не готова хотя бы одна часть. Эти камеры сервер и повторяет. */
export function failedCameras({ parts }: Export): { n: number; total: number } {
  const failed = parts.filter((p) => p.state === "fail" || p.state === "cancel");
  return { n: new Set(failed.map((p) => p.uid)).size, total: new Set(parts.map((p) => p.uid)).size };
}
/** Камеры, от которых не вышло ничего: в общем файле их нет, хотя его имя и размер об этом молчат. */
export function absentCameras({ parts }: Export): string[] {
  const got = new Set(parts.filter((p) => p.state === "ok").map((p) => p.uid));
  return [...new Set(parts.map((p) => p.uid))].filter((uid) => !got.has(uid));
}
/** Числа для слов о неудачных камерах. `some`: кто-то из них часть файлов дал, «без файла» о нём сказать нельзя. */
export function failedWords(job: Export): { n: number; total: number; some: "yes" | "no" } {
  const failed = failedCameras(job);
  return { ...failed, some: absentCameras(job).length < failed.n ? "yes" : "no" };
}
/** Одна причина на все неудачные части. Причин несколько или сервер их не назвал — причины нет. */
export function failedCode({ parts }: Export): ExportPart["code"] {
  const codes = new Set(parts.filter((p) => p.state === "fail").map((p) => p.code));
  return codes.size === 1 ? [...codes][0] : undefined;
}
/** Состояние для человека: «Готово» сервер пишет и тогда, когда файл дала только часть камер. */
export function outcome(job: Export): Export["state"] | "partly" {
  return job.state === "done" && failedCameras(job).n > 0 ? "partly" : job.state;
}
/**
 * Последний повтор неудачных камер этого задания; удалили его — повтора нет. Повтор ничего не дал, и его повторили тоже —
 * нужен следующий: в нём те же камеры. Дал хоть одну — его файлы только в нём, дальше ведёт он сам.
 */
export function retryOf(job: Export, jobs: readonly Export[]): Export | undefined {
  const retry = jobs
    .filter((x) => x.retryOf === job.id)
    .reduce<Export | undefined>(
      (last, x) => (last && Date.parse(last.createdAt) >= Date.parse(x.createdAt) ? last : x),
      undefined,
    );
  return (retry && !retry.parts.some((p) => p.state === "ok") && retryOf(retry, jobs)) || retry;
}

export function upsertExport(client: QueryClient, job: Export, print = false) {
  if (print) printing.add(job.id);
  client.setQueryData<Export[]>(EXPORTS, (list) =>
    !list
      ? undefined
      : list.some((x) => x.id === job.id)
        ? list.map((x) => (x.id === job.id ? job : x))
        : [job, ...list],
  );
}
export function dropExport(client: QueryClient, id: string) {
  client.setQueryData<Export[]>(EXPORTS, (list) => list?.filter((x) => x.id !== id));
}
/** Задание «Печати» закончилось: вернёт true один раз. */
export function printReady(job: Export): boolean {
  return !isRunning(job) && printing.delete(job.id);
}
