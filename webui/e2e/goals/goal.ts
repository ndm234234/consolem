import type { Page, TestInfo } from "@playwright/test";
import { expect, startStand, test as base } from "../stand.ts";

export { expect, skipCountdown } from "../stand.ts";

// Сценарии целей (docs/tests-reorg.md, раздел 10): путь пользователя к цели и проверка итога на сервере — только через
// контракт. Одна и та же цель идёт:
//   - на своём стенде: набор GOALS_FIXTURE (по умолчанию demo), сброс перед каждым тестом;
//   - на чужом сервере контракта (стенд w2c, NGP): CONSOLEM_API=http://адрес. Стенд тогда только отдаёт страницу и
//     пересылает API (tools/serve_api.mjs --proxy), сброса нет: цель сама находит нужное и возвращает, что изменила.
//     Сервер с входом — ещё CONSOLEM_API_COOKIE="session=…". Сервер один на все цели, поэтому воркер один
//     (playwright.config.ts): две цели не берут один объект.
// Правила цели:
//   - нет /test/*, постоянных uid и имён набора: объект ищут через API по виду и возможностям (api.pick);
//   - что цель изменила, она возвращает (api.keep, api.undo); удаляет только то, что создала сама (api.removeNew
//     с признаком своего: метка api.mark в имени, объект цепочки); уборка, которая не прошла, — провал;
//   - нужного нет на сервере — пропуск с причиной (api.need, api.absent). На наборе demo нужное есть всегда: там это
//     провал, иначе регрессия контракта или набора тихо выключила бы цель;
//   - проверка — как сказал пользователь, о каждом объекте цепочки: не только тот, что на экране.
const FOREIGN = process.env["CONSOLEM_API"] ?? "";
const FIXTURE = process.env["GOALS_FIXTURE"] ?? "demo";
/** Цель идёт на чужом сервере: данные чужие, их не сбрасывают. */
export const foreign = FOREIGN !== "";
/** Ночной прогон («Карта тестов»): долгие сценарии и сверка таблиц с контрактом. */
export const night = (process.env["GOALS_FIELDS"] ?? "") !== "";
/** Набор demo своего стенда (так идёт CI): всё нужное в нём есть, пропуск — провал. */
export const strict = !foreign && FIXTURE === "demo";
/** Ожидание «есть ли это вообще» (строка дерева, кнопка плана): машины GitHub медленнее, там ждём втрое дольше. */
export const wait = (ms: number) => (process.env["CI"] ? ms * 3 : ms);

export interface Unit {
  uid: string;
  kind: string;
  name: string;
  version: string;
  parentId: string | null;
  domainId?: string | null;
  folders?: string[];
  /** Что этот объект правит; нет — всё, что объявил вид (Unit.writable) */
  writable?: string[] | null;
  /** Чего вошедшему с ним нельзя из-за прав (Unit.denied) */
  denied?: { ability: string; fields?: string[]; except?: string[] }[] | null;
  properties: Record<string, unknown>;
  /** link — связь с объектом: offline — сервер не применит правку */
  status?: { link?: string } | null;
}
export interface Kind {
  kind: string;
  label: string | { text?: string };
  capabilities?: string[];
  /** Профили вида: vms.volume/1 */
  implements?: string[];
  /** rule: false — событие только для журнала, правило его не ждёт */
  events?: { id: string; rule?: boolean }[];
  actions?: { id: string; ruleAction?: boolean; params?: { properties?: Record<string, { enum?: string[] }> } }[];
  createParents?: string[];
  schema?: { properties?: Record<string, { readOnly?: boolean }> };
}
/** Поле, которое сервер даёт менять у этого объекта: размещённого, не «нераспределённого» из поиска в сети, без запрета
 * на правку поля (Unit.denied) и с правом на него (Unit.writable; нет списка — всё, что объявил вид). Так же судит
 * консоль: core/kinds/rights.ts, abilities.ts */
export const may = (u: Unit, field: string) =>
  !u.parentId?.startsWith("unalloc:") &&
  !u.denied?.some((d) => d.ability === "edit" && (d.fields ? d.fields.includes(field) : !d.except?.includes(field))) &&
  (!u.writable || u.writable.includes(field) || u.writable.includes(`properties.${field}`));
interface Reference {
  capabilities: { operations: string[]; features?: string[]; sections?: { id: string }[] };
  ruleActions?: { source: string; action: string; fields?: { id: string }[] }[];
  ruleTargets?: { fromEvent?: boolean };
  templateVars?: { name: string }[];
}
interface Page$<T> {
  items: T[];
  nextCursor?: string | null;
}

/** API сервера цели: чтение, правка с версией и уборка после теста. */
export class Api {
  private readonly undos: { what: string; run: () => Promise<unknown> }[] = [];
  private ref: Promise<Reference> | undefined;
  private kindList: Promise<Kind[]> | undefined;
  private marks = 0;

  readonly url: string;
  private readonly info: TestInfo;
  /** Метка этой цели: она в каждом имени, которое цель даёт, — по ней уборка узнаёт своё */
  readonly tag = crypto.randomUUID().replace(/-/g, "").slice(0, 6);

  constructor(url: string, info: TestInfo) {
    this.url = url;
    this.info = info;
  }
  /** Новое имя: своё на каждый вызов и с меткой цели. Прогоны на чужом сервере идут друг за другом. */
  mark(word: string) {
    this.marks += 1;
    return `${word} ${this.tag}${String(this.marks)}`;
  }
  /** Нужного нет: на чужом сервере и другом наборе — пропуск с причиной, на demo — провал. */
  absent(missing: boolean, why: string) {
    if (!missing) return;
    if (strict) throw new Error(`На наборе demo этого не должно не хватать: ${why}`);
    this.info.skip(true, why);
  }
  reference() {
    this.ref ??= this.get<Reference>("/reference");
    return this.ref;
  }

  async send<T = unknown>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const res = await fetch(this.url + path, {
      method,
      headers: { ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...headers },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`${method} ${path} → ${String(res.status)}: ${text.slice(0, 300)}`);
    return (text ? JSON.parse(text) : undefined) as T;
  }
  get<T>(path: string) {
    return this.send<T>("GET", path);
  }
  /** Список целиком, по страницам (nextCursor). */
  async all<T>(path: string): Promise<T[]> {
    const out: T[] = [];
    for (let cursor: string | null | undefined = undefined; ;) {
      const sep = path.includes("?") ? "&" : "?";
      const page: Page$<T> = await this.get(path + (cursor ? `${sep}cursor=${encodeURIComponent(cursor)}` : ""));
      out.push(...page.items);
      cursor = page.nextCursor;
      if (!cursor) return out;
    }
  }
  unit(uid: string) {
    return this.get<Unit>(`/units/${encodeURIComponent(uid)}`);
  }
  units(query: string) {
    return this.all<Unit>(`/units?${query}`);
  }
  kinds() {
    this.kindList ??= this.get<Page$<Kind>>("/kinds").then((k) => k.items);
    return this.kindList;
  }
  /** Система объявила операции (GET /reference → capabilities.operations). */
  async can(...operations: string[]) {
    const { capabilities } = await this.reference();
    return operations.every((op) => capabilities.operations.includes(op));
  }
  /** Система объявила необязательную возможность (GET /reference → capabilities.features). */
  async feature(name: string) {
    return ((await this.reference()).capabilities.features ?? []).includes(name);
  }
  /** Нет операций у сервера — пропуск с их именами (api.absent). */
  async need(...operations: string[]) {
    const missing: string[] = [];
    for (const op of operations) if (!(await this.can(op))) missing.push(op);
    this.absent(missing.length > 0, `сервер не объявил: ${missing.join(", ")}`);
  }
  /** Раздела нет у сервера (capabilities.sections), и консоль его не показывает — пропуск (api.absent). */
  async needSection(id: string) {
    const { sections = [] } = (await this.reference()).capabilities;
    this.absent(!sections.some((s) => s.id === id), `сервер не объявил раздел ${id}`);
  }
  /** Первый объект вида, который подходит; нет — пропуск (api.absent). */
  async pick(
    kind: string,
    fits: (u: Unit) => boolean = () => true,
    why = `на сервере нет подходящего объекта вида ${kind}`,
  ): Promise<Unit> {
    const found = (await this.units(`kind=${encodeURIComponent(kind)}&limit=200`)).find(fits);
    this.absent(!found, why);
    return found as Unit;
  }
  /** Правка объекта по контракту, с его версией (PATCH /units/{uid}, If-Match). */
  async patch(uid: string, body: { name?: string; folders?: string[]; properties?: Record<string, unknown> }) {
    const { version } = await this.unit(uid);
    return this.send("PATCH", `/units/${encodeURIComponent(uid)}`, body, { "If-Match": `"${version}"` });
  }
  /** После теста: шаги идут в обратном порядке, сбой одного не мешает остальным. */
  undo(what: string, run: () => Promise<unknown>) {
    this.undos.push({ what, run });
  }
  /** Вернуть имя и названные свойства объекта такими, какие они сейчас. */
  async keep(uid: string, properties: string[] = []) {
    const was = await this.unit(uid);
    const props = Object.fromEntries(properties.map((p) => [p, was.properties[p] ?? null]));
    this.undo(`вернуть «${was.name}»`, async () => {
      const now = await this.unit(uid).catch(() => null);
      if (!now) return;
      const changed = Object.fromEntries(Object.entries(props).filter(([p, v]) => now.properties[p] !== v));
      if (now.name === was.name && !Object.keys(changed).length) return;
      await this.patch(uid, {
        ...(now.name === was.name ? {} : { name: was.name }),
        ...(Object.keys(changed).length ? { properties: changed } : {}),
      });
    });
    return was;
  }
  /** Вернуть папки объекта такими, какие они сейчас (Unit.folders). */
  async keepFolders(uid: string) {
    const was = [...((await this.unit(uid)).folders ?? [])];
    this.undo(`вернуть папки ${uid}`, async () => {
      const now = (await this.unit(uid)).folders ?? [];
      if (now.join() !== was.join()) await this.patch(uid, { folders: was });
    });
  }
  /** Что цель создаст, удалить после неё. Удаляется только новое (его не было в списке до цели) и своё (mine: метка
   * в имени, объект цепочки): на чужом сервере в это время работают люди, их новое уборка не трогает. */
  async removeNew<T>(
    what: string,
    list: () => Promise<T[]>,
    id: (x: T) => string,
    mine: (x: T) => boolean,
    remove: (fresh: T[]) => Promise<unknown>,
  ) {
    const before = new Set((await list()).map(id));
    this.undo(`удалить новые: ${what}`, async () => {
      const fresh = (await list()).filter((x) => !before.has(id(x)) && mine(x));
      if (fresh.length) await remove(fresh);
    });
  }
  /** Удалить объекты и правила по контракту (POST /objects/delete); строка, которая не удалилась, — ошибка. */
  async deleteObjects(items: { id: string; version: string }[]) {
    const res = await this.send<{ failed?: { id: string; code?: string }[] }>("POST", "/objects/delete", {
      idempotencyKey: crypto.randomUUID(),
      items,
    });
    if (res.failed?.length) throw new Error(`не удалились: ${JSON.stringify(res.failed)}`);
  }
  async cleanup() {
    const failed: string[] = [];
    for (const { what, run } of this.undos.reverse()) {
      try {
        await run();
      } catch (e) {
        failed.push(`${what}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    // Провал и на своём стенде: CI идёт только там, а сломанная уборка проявится уже на чужом сервере
    if (failed.length) throw new Error(`Уборка после цели не прошла:\n${failed.join("\n")}`);
  }
}

interface GoalFixtures {
  api: Api;
  /** Нарушения CSP на всех вкладках цели (как openApp в stand.ts): цель с нарушением падает */
  csp: undefined;
  /** Открыть консоль с начала; hash — ссылка на объект (#node=uid&tab=…), как у пользователя из закладки. */
  go: (hash?: string) => Promise<void>;
}

export const test = base.extend<GoalFixtures, { stand: Awaited<ReturnType<typeof startStand>> }>({
  stand: [
    async ({}, use) => {
      const stand = await startStand(foreign ? ["--page", "--proxy", FOREIGN] : ["--page", "--fixture", FIXTURE]);
      await use(stand);
      stand.stop();
    },
    { scope: "worker" },
  ],
  // Сброс — только своего стенда и на набор цели (у stand.ts — всегда demo). Переопределение остаётся автоматическим,
  // как в stand.ts
  fresh: async ({ stand }, use) => {
    if (!foreign) {
      const res = await fetch(`${stand.url}/test/reset`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fixture: FIXTURE, freezeClock: false }),
      });
      if (!res.ok) throw new Error(`Стенд не сбросился: ${String(res.status)}`);
    }
    await use(undefined);
  },
  api: async ({ stand, context }, use, info) => {
    const api = new Api(stand.url, info);
    await use(api);
    // Цель упала посреди записи: открытая страница дописала бы своё уже после уборки
    if (info.status !== info.expectedStatus)
      for (const page of context.pages()) await page.goto("about:blank").catch(() => undefined);
    await api.cleanup();
  },
  csp: [
    async ({ context }, use) => {
      const violations: string[] = [];
      context.on("console", (m) => {
        if (/Content.Security.Policy/i.test(m.text())) violations.push(m.text());
      });
      await use(undefined);
      if (violations.length) throw new Error(`Нарушена CSP:\n${violations.join("\n")}`);
    },
    { auto: true },
  ],
  go: async ({ page, stand }, use) => {
    await use((hash = "") => openConsole(page, stand.url, hash));
  },
});
test.use({ ui: "new" });

/** Консоль с начала. Смена одного # страницу не перезагружает, поэтому сперва пустая страница. Черновик живёт во вкладке
 * (sessionStorage) и переживает перезагрузку: шагу, которому нужен чистый черновик, — новая вкладка (context.newPage). */
export async function openConsole(page: Page, url: string, hash = "", clean = false) {
  if (clean) {
    // Вид дерева («Папки», раскрытые ветки) живёт в localStorage и общий у вкладок: прошлый шаг его меняет
    await page.goto(`${url}/webui/dist/e2e/config.json`);
    await page.evaluate(() => {
      localStorage.clear();
      // Начатые мастера и разговоры с Ассистентом (core/personal.ts)
      for (const key of Object.keys(sessionStorage))
        if (/^(cfg\.|consolem\.next\.)/.test(key)) sessionStorage.removeItem(key);
    });
  }
  await page.goto("about:blank");
  await page.goto(`${url}/webui/dist/e2e/index.html${hash}`);
}

/** Правка ждёт плана: «Показать план (N)» → «Применить (N)» → итог. Плана нет (правка ушла сразу) — false. */
export async function applyPlan(page: Page) {
  const show = page.getByRole("button", { name: /^Показать план \([1-9]/ });
  if (
    !(await show.waitFor({ timeout: wait(3_000) }).then(
      () => true,
      () => false,
    ))
  )
    return false;
  await show.click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Применить \([1-9]/ })
    .click();
  await expect(page.getByText(/^Применено: /)).toBeVisible();
  return true;
}
