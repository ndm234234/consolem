// ── Запросы всех сценариев (docs/tests-reorg.md, 10.2, Ц-1) ──
// REQUESTS=1 (ночью, tools/test-map.mjs map): каждый тест пишет, что его страницы отправили на стенд. По этим записям
// tools/untested.mjs называет поля и операции, которых не проверил ни один сценарий. Журнал записей (journal.ts) — другое:
// он сверяет порядок и тела с эталоном, и только в e2e/app.
import fs from "node:fs";
import path from "node:path";
import type { BrowserContext, TestInfo } from "@playwright/test";

/** Запрос, который сервер принял (2xx). У чтения — только путь */
export interface Sent {
  m: string;
  p: string;
  b?: unknown;
  /** Ответ дал сам тест (route.fulfill): дошёл ли запрос до стенда, неизвестно */
  mocked?: true;
}
/** Файл одного теста. Запросы — только у прошедшего: упавший ничего не доказал */
export interface TestRequests {
  test: string;
  title: string;
  status: string;
  sent: Sent[];
  /** uid объекта из записей → его вид */
  kinds: Record<string, string>;
}

export const REQUESTS = path.resolve(import.meta.dirname, "../node_modules/.cache/test-map/requests");

/** Записывать запросы всех вкладок теста. Чужие адреса и служебное стенда — не в счёт */
export function collect(context: BrowserContext, standUrl: string) {
  const sent = new Map<string, Sent>();
  const pending: Promise<void>[] = [];
  context.on("response", (res) => {
    const req = res.request();
    const url = new URL(req.url());
    const m = req.method();
    const type = req.resourceType();
    if (url.origin !== standUrl || !res.ok() || (type !== "fetch" && type !== "xhr")) return;
    if (/^\/(webui|old|__csp|__report|test)\//.test(url.pathname)) return;
    const add = (r: Sent) => void sent.set(JSON.stringify(r), r);
    if (m === "GET") {
      add({ m, p: url.pathname });
      return;
    }
    const text = req.postData();
    let b: unknown = text ?? undefined;
    try {
      if (text !== null) b = JSON.parse(text);
    } catch {
      // Не JSON: файл — тело как есть не нужно
      b = undefined;
    }
    const base: Sent = { m, p: url.pathname, ...(b === undefined ? {} : { b }) };
    pending.push(
      res.serverAddr().then(
        (addr) => {
          add(addr ? base : { ...base, mocked: true });
        },
        // Вкладку уже закрыли: ответ был настоящий или нет, не узнать
        () => {
          add({ ...base, mocked: true });
        },
      ),
    );
  });
  /** После теста: дождаться разбора ответов, узнать виды объектов и записать файл */
  return async function save(info: TestInfo) {
    await Promise.all(pending);
    const passed = info.status === "passed";
    const all = passed ? [...sent.values()] : [];
    const kinds: Record<string, string> = {};
    for (const uid of new Set(all.flatMap(uids))) {
      const res = await fetch(`${standUrl}/units/${encodeURIComponent(uid)}`).catch(() => null);
      if (res?.ok) kinds[uid] = ((await res.json()) as { kind: string }).kind;
    }
    const out: TestRequests = {
      test: path.relative(path.resolve(import.meta.dirname, ".."), info.file).replaceAll(path.sep, "/"),
      title: info.titlePath.slice(1).join(" › "),
      status: info.status ?? "",
      sent: all,
      kinds,
    };
    fs.mkdirSync(REQUESTS, { recursive: true });
    fs.writeFileSync(path.join(REQUESTS, `${info.testId}.json`), JSON.stringify(out));
  };
}

/** Объекты, которых касается запись: адрес /units/{uid} и шаги операции */
function uids({ m, p, b }: Sent): string[] {
  if (m === "GET") return [];
  const own = /^\/units\/([^/]+)/.exec(p)?.[1];
  const items = (b as { items?: { uid?: unknown }[] } | undefined)?.items;
  return [
    ...(own && own !== "validate" ? [decodeURIComponent(own)] : []),
    ...(p === "/operations" && Array.isArray(items) ? items.map((i) => i.uid) : []),
  ].filter((u) => typeof u === "string");
}
