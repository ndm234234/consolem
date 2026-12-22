// ── Журнал записей (docs/tests-reorg.md, 4.5, О18) ──
// Все запросы страницы к стенду, кроме GET: метод, путь, тело. Эталон пишет JOURNAL=write (до переключения его писал проект old)
// (e2e/app/__journal__/<сценарий>.json, по тесту), оба проекта сверяют себя с ним. Намеренные отличия React — known.ts
import fs from "node:fs";
import path from "node:path";
import type { Page, Request, TestInfo } from "@playwright/test";
import { KNOWN } from "./app/__journal__/known.ts";

interface Rec {
  /** Ступень: запросы, пока хоть один из них ждёт ответа. Порядок сверяется только между ступенями */
  s: number;
  m: string;
  p: string;
  b?: unknown;
  ifMatch?: string;
}
const repo = path.resolve(import.meta.dirname, "../..");
// Не пишем: подписка потока зависит от раскрытого дерева, сессия видео — от раскладки (размер, сколько плееров); служебное стенда;
// neural.listModels — чтение: список файлов нейросетей контракт отдаёт командой, на сервере она ничего не меняет
const skip = (m: string, p: string) =>
  /^\/(__csp|__report|test\/)/.test(p) ||
  (m === "PUT" && /^\/stream\/.+\/watch/.test(p)) ||
  (m === "POST" && /^\/units\/[^/]+\/live$/.test(p)) ||
  (m === "POST" && /^\/units\/[^/]+\/actions\/neural\.listModels$/.test(p));
/** Запрос меняет данные сервера. Проверка плана их не меняет, хотя в журнал и идёт. */
export const isWrite = (r: Request) => {
  const { pathname } = new URL(r.url());
  return r.method() !== "GET" && pathname !== "/units/validate" && !skip(r.method(), pathname);
};
/** Сервер ещё выполняет операцию: создание, удаление и команду он продолжает после ответа (202). */
export const serverBusy = async (standUrl: string) =>
  ((await (await fetch(`${standUrl}/operations`)).json()) as { items: { state: string }[] }).items.some(
    (o) => o.state === "running",
  );
const UID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
// uid из наборов стенда — одни и те же в каждом прогоне; новые получают метку <uidN>
const known = new Set(
  fs
    .readdirSync(path.join(repo, "api/fixtures"))
    .filter((f) => f.endsWith(".json"))
    .flatMap((f) => fs.readFileSync(path.join(repo, "api/fixtures", f), "utf8").match(UID) ?? []),
);
const TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:?\d\d)?$/;
const VARY =
  /^(idempotencyKey|version|opId|operationId|requestId|clientId|at|time|createdAt|updatedAt|startedAt|since|until)$/;

/** Записывать запросы страницы; done() — дождаться ответов и вернуть журнал с метками */
export function record(page: Page, standUrl: string) {
  const raw: (Rec & { at: number })[] = [];
  const open = new Set<Request>();
  let stage = 0;
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (r.method() === "GET" || url.origin !== standUrl || skip(r.method(), url.pathname)) return;
    if (!open.size && raw.length) stage++;
    open.add(r);
    const text = r.postData();
    let b: unknown = text ?? undefined;
    try {
      if (text !== null) b = JSON.parse(text);
    } catch {}
    const im = r.headers()["if-match"];
    raw.push({
      s: stage,
      m: r.method(),
      p: url.pathname + url.search,
      b,
      ...(im ? { ifMatch: im } : {}),
      at: Date.now(),
    });
  });
  const close = (r: Request) => open.delete(r);
  page.on("requestfinished", close);
  page.on("requestfailed", close);
  return async function done(): Promise<Rec[]> {
    // Запрос последнего действия может уйти уже после проверки на экране, а правило — после конца операции:
    // ждём, пока нет ответов в пути и идущих операций стенда, и тишины: 150 мс, а после операции — 600 мс
    // (React узнаёт её конец опросом раз в 400 мс, src/core/ops/queue.ts). Не дольше 3 с
    const quiet = () => (raw.some((r) => r.p.startsWith("/operations")) ? 600 : 150);
    for (const end = Date.now() + 3000; Date.now() < end; await new Promise((ok) => setTimeout(ok, 25)))
      if (!open.size && Date.now() - (raw.at(-1)?.at ?? 0) > quiet() && !(await serverBusy(standUrl))) break;
    const labels = new Map<string, string>();
    const label = (kind: string, v: string) => {
      const had = labels.get(kind + v);
      if (had) return had;
      const made = `<${kind}${String(labels.size + 1)}>`;
      labels.set(kind + v, made);
      return made;
    };
    const str = (v: string) => (TIME.test(v) ? "<time>" : v.replace(UID, (u) => (known.has(u) ? u : label("uid", u))));
    // Версии объектов сервер двигает и сам (состояние, поток): значение — метка, uid — как есть
    const norm = (v: unknown, key = ""): unknown =>
      VARY.test(key) && v != null && typeof v !== "object"
        ? `<${key}>`
        : key === "expectedVersions" && v && typeof v === "object"
          ? Object.fromEntries(Object.keys(v).map((k) => [str(k), "<version>"]))
          : typeof v === "string"
            ? str(v)
            : Array.isArray(v)
              ? v.map((x) => norm(x))
              : v && typeof v === "object"
                ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, norm(x, k)]))
                : v;
    return raw.map(({ s, m, p, b, ifMatch }) => ({
      s,
      m,
      p: str(p),
      b: norm(b),
      ...(ifMatch ? { ifMatch: "<etag>" } : {}),
    }));
  };
}

const key = (r: Rec) =>
  `${r.m} ${r.p}${r.b === undefined ? "" : " " + JSON.stringify(r.b)}${r.ifMatch ? " If-Match" : ""}`;
const show = (v: unknown) => (v === undefined ? "нет" : JSON.stringify(v));
/** Поля тела, которые различаются: путь и два значения */
function fields(a: unknown, b: unknown, at = "тело"): string[] {
  if (JSON.stringify(a) === JSON.stringify(b)) return [];
  if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b))
    return [`${at}: эталон ${show(a)}, здесь ${show(b)}`];
  const ks = [...new Set([...Object.keys(a), ...Object.keys(b)])];
  return ks.flatMap((k) => fields((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${at}.${k}`));
}

/** Расхождения журнала с эталоном, по строке на каждое */
export function compare(ref: Rec[], act: Rec[]): string[] {
  // Запись React — к первой такой же записи эталона; ступени эталона в порядке записей React не убывают
  const missing = [...ref];
  const extra: Rec[] = [];
  const out: string[] = [];
  let last = -1;
  for (const r of act) {
    const j = missing.findIndex((x) => key(x) === key(r));
    const [x] = j < 0 ? [] : missing.splice(j, 1);
    if (!x) {
      extra.push(r);
      continue;
    }
    if (x.s < last) out.push(`порядок: ${key(r)} — раньше, чем в эталоне`);
    last = Math.max(last, x.s);
  }
  for (const r of extra) {
    const j = missing.findIndex((x) => x.m === r.m && x.p === r.p);
    const [x] = j < 0 ? [] : missing.splice(j, 1);
    if (!x) out.push(`лишняя: ${key(r)}`);
    else {
      out.push(...fields(x.b, r.b).map((f) => `поле: ${r.m} ${r.p} ${f}`));
      if (!x.ifMatch !== !r.ifMatch)
        out.push(
          `поле: ${r.m} ${r.p} If-Match: эталон ${x.ifMatch ? "есть" : "нет"}, здесь ${r.ifMatch ? "есть" : "нет"}`,
        );
    }
  }
  return [...out, ...missing.map((r) => `нет: ${key(r)}`)];
}

/** Сверить журнал теста с эталоном или (JOURNAL=write) записать эталон */
export function check(info: TestInfo, ui: "old" | "new", recs: Rec[]) {
  const file = path.join(
    path.dirname(info.file),
    "__journal__",
    path.basename(info.file).replace(/\.spec\.ts$/, ".json"),
  );
  const title = info.titlePath.slice(1).join(" › ");
  if (process.env["JOURNAL"] === "write") {
    writeEntry(file, title, recs);
    return;
  }
  const all = fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, Rec[]>) : {};
  const ref = all[title];
  if (!ref)
    throw new Error(
      `Журнал записей: нет эталона «${title}» в ${path.relative(repo, file)}. Записать: JOURNAL=write playwright test --project=new-chromium ${path.relative(path.join(repo, "webui"), info.file)}`,
    );
  const name = `${path.basename(info.file)} › ${title}`;
  const left = compare(ref, recs).filter(
    (line) => !(ui === "new" && KNOWN.some((k) => (!k.test || k.test.test(name)) && k.line.test(line))),
  );
  if (!left.length) return;
  // Журнал этого прогона — рядом со следами теста: сравнить целиком
  fs.writeFileSync(info.outputPath("journal.json"), JSON.stringify(recs, null, 1));
  throw new Error(
    `Журнал записей (${ui}) расходится с эталоном ${path.relative(repo, file)}:\n  ${left.join("\n  ")}\n` +
      (ui === "old"
        ? "Старая консоль заморожена: эталон под неё не переписывай."
        : "Ошибка React или намеренная правка: тогда перепиши эталон этого сценария (JOURNAL=write).") +
      `\nЖурнал прогона: ${path.relative(repo, info.outputPath("journal.json"))}`,
  );
}

/** Записать один тест в файл эталона: воркеры пишут один файл, поэтому — под замком (папка) */
function writeEntry(file: string, title: string, recs: Rec[]) {
  const lock = file + ".lock";
  fs.mkdirSync(path.dirname(file), { recursive: true });
  for (let n = 0; ; n++) {
    try {
      fs.mkdirSync(lock);
      break;
    } catch {
      if (n > 400) throw new Error(`Замок ${lock} не снят: удали папку`);
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
    }
  }
  try {
    const all = fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, Rec[]>) : {};
    all[title] = recs;
    const sorted = Object.fromEntries(
      Object.keys(all)
        .sort()
        .map((k) => [k, all[k]]),
    );
    fs.writeFileSync(file, JSON.stringify(sorted, null, 1) + "\n");
  } finally {
    fs.rmdirSync(lock);
  }
}
