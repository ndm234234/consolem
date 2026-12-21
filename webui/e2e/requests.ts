// ── Запросы всех сценариев (docs/tests-reorg.md, 10.2, Ц-1) ──
// REQUESTS=1 (ночью, tools/test-map.mjs map): каждый тест пишет, что его страницы отправили на стенд. По этим записям
// tools/untested.mjs называет поля и операции, которых не проверил ни один сценарий. Журнал записей (journal.ts) — другое:
// он сверяет порядок и тела с эталоном, и только в e2e/app.
import fs from "node:fs";
import path from "node:path";
import type { BrowserContext, Response, TestInfo } from "@playwright/test";

/** Запрос, который стенд принял (2xx). У чтения — только путь, у записи — и параметры адреса */
export interface Sent {
  m: string;
  p: string;
  /** Тело. Строки и шаги, которых стенд не выполнил, убраны: они ничего не записали */
  b?: unknown;
  /** Ответ дал сам тест (route.fulfill без route.fetch): стенд запроса не видел */
  mocked?: true;
}
/** Файл одного теста. Запросы — только у прошедшего: упавший ничего не доказал */
export interface TestRequests {
  test: string;
  title: string;
  status: string;
  sent: Sent[];
  /** uid объекта, который правили или которому дали команду, → его вид */
  kinds: Record<string, string>;
}

export const REQUESTS = path.resolve(import.meta.dirname, "../node_modules/.cache/test-map/requests");

type Items = { items?: { uid?: unknown; patch?: unknown; action?: unknown }[] } | undefined;
const itemsOf = (b: unknown) => (Array.isArray((b as Items)?.items) ? ((b as Items)?.items ?? []) : []);
const answer = async <T>(url: string) => {
  const res = await fetch(url).catch(() => null);
  return res?.ok ? ((await res.json()) as T) : null;
};

/** Записывать запросы всех вкладок теста. Файлы страницы и служебное стенда — не в счёт */
export function collect(context: BrowserContext) {
  const reads = new Set<string>();
  const writes: Write[] = [];
  const kinds = new Map<string, string>();
  const pending: Promise<void>[] = [];
  const learn = async (origin: string, r: Sent) => {
    for (const uid of uids(r).filter((u) => !kinds.has(u))) {
      const unit = await answer<{ kind: string }>(`${origin}/units/${encodeURIComponent(uid)}`);
      if (unit) kinds.set(uid, unit.kind);
    }
  };
  context.on("response", (res) => {
    const req = res.request();
    const url = new URL(req.url());
    const m = req.method();
    const type = req.resourceType();
    if (!res.ok() || (type !== "fetch" && type !== "xhr")) return;
    if (/^\/(webui|old|__csp|__report|test)\//.test(url.pathname)) return;
    // Этот заголовок стенд ставит на каждый ответ (tools/serve_api.mjs, cors), и ответ, который тест взял у стенда
    // (route.fetch) и отдал странице, его хранит. Нет заголовка — ответ придумал тест. serverAddr() их не различает
    const mocked = res.headers()["access-control-expose-headers"] === undefined;
    if (m === "GET") {
      if (!mocked) reads.add(url.pathname);
      return;
    }
    const text = req.postData();
    let b: unknown;
    try {
      if (text !== null) b = JSON.parse(text);
    } catch {
      // Не JSON — файл: тело не нужно
    }
    const r: Sent = { m, p: url.pathname + url.search, ...(b === undefined ? {} : { b }) };
    if (mocked) {
      writes.push({ r: { ...r, mocked }, origin: url.origin });
      return;
    }
    const write: Write = { r, origin: url.origin };
    writes.push(write);
    // Вид узнаём сразу: к концу теста объекта может не быть
    pending.push(Promise.all([learn(url.origin, r), outcome(res, write)]).then(() => undefined));
  });
  /** После теста: дождаться разбора ответов, спросить у стенда итог операций и записать файл */
  return async function save(info: TestInfo) {
    await Promise.all(pending);
    const passed = info.status === "passed";
    const sent = new Map<string, Sent>();
    const add = (r: Sent) => sent.set(JSON.stringify(r), r);
    if (passed) {
      for (const p of reads) add({ m: "GET", p });
      for (const { r, origin, operation, failed } of writes) {
        await learn(origin, r);
        const end = operation && (await finished(`${origin}/operations/${operation}`));
        add(without(r, end ? failedSteps(end) : (failed ?? [])));
      }
    }
    const out: TestRequests = {
      test: path.relative(path.resolve(import.meta.dirname, ".."), info.file).replaceAll(path.sep, "/"),
      title: info.titlePath.slice(1).join(" › "),
      status: info.status ?? "",
      sent: [...sent.values()],
      kinds: passed ? Object.fromEntries(kinds) : {},
    };
    fs.mkdirSync(REQUESTS, { recursive: true });
    fs.writeFileSync(path.join(REQUESTS, `${info.testId}.json`), JSON.stringify(out));
  };
}

/** Объекты, которых касается запись: адрес /units/{uid} и шаги операции с правкой или командой */
function uids({ m, p, b, mocked }: Sent): string[] {
  if (mocked) return [];
  const own = /^\/units\/([^/?]+)(\/actions\/|$|\?)/.exec(p)?.[1];
  return [
    ...(own && (m === "PATCH" || p.includes("/actions/")) ? [decodeURIComponent(own)] : []),
    ...(/^\/operations(\?|$)/.test(p) ? itemsOf(b).flatMap((i) => (i.patch || i.action ? [i.uid] : [])) : []),
  ].filter((u) => typeof u === "string");
}

interface Write {
  r: Sent;
  origin: string;
  /** Операция, итог которой спросим после теста; стенд сбросили посреди теста — остаётся failed из первого ответа */
  operation?: string;
  failed?: number[];
}
/** Ответ POST /units (failed — строки, которых нет) и операция (итог по шагам) */
interface Outcome {
  id?: string;
  state?: string;
  failed?: unknown;
  items?: { index: number; state: string }[];
}
const failedSteps = ({ failed, items }: Outcome) => [
  ...(Array.isArray(failed) ? (failed as { index: number }[]).map((f) => f.index) : []),
  ...(items ?? []).filter((i) => i.state !== "ok").map((i) => i.index),
];
/** Итог операции. Тест кончился раньше неё — ждём не дольше 3 с: шаг, который не дошёл до конца, ничего не записал */
async function finished(url: string) {
  for (const until = Date.now() + 3000; ; await new Promise((ok) => setTimeout(ok, 50))) {
    const now = await answer<Outcome>(url);
    if (now?.state !== "running" || Date.now() > until) return now;
  }
}
/** Запись без строк и шагов, которых стенд не выполнил */
function without(r: Sent, failed: number[]): Sent {
  if (!failed.length || !itemsOf(r.b).length) return r;
  return { ...r, b: { ...(r.b as object), items: itemsOf(r.b).filter((_, i) => !failed.includes(i)) } };
}
/** 2xx — ещё не «выполнено»: у групповой записи итог свой у каждой строки, а операция могла не кончиться */
async function outcome(res: Response, write: Write) {
  if (!/^\/(units|operations)(\?|$)/.test(write.r.p) || !itemsOf(write.r.b).length) return;
  // Вкладку закрыли раньше, чем прочли ответ: тогда запись остаётся целиком
  const body = (await res.json().catch(() => null)) as Outcome | null;
  if (!body) return;
  if (body.id && write.r.p.startsWith("/operations")) write.operation = body.id;
  write.failed = failedSteps(body);
}
