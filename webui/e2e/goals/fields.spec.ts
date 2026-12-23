import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { ElementHandle, Locator, Page, Route } from "@playwright/test";
import { Api, expect, openConsole, strict, test, type Unit, wait } from "./goal.ts";

// Ц-4 (docs/tests-reorg.md, раздел 10): каждое поле, которое пользователь видит в карточке объекта, сохраняется. Виды,
// объекты и поля — с сервера цели. Сценарий открывает карточку объекта каждого вида и по очереди меняет каждый элемент
// на каждой её вкладке, как пользователь: щелчок, другой вариант списка, другое число или текст. Один элемент — одно
// применение: какое поле он пишет, сценарий узнаёт из запроса консоли к серверу, а не по подписи (карточки называют поля
// своими словами). Проверки:
//   - сервер хранит то, что консоль отправила;
//   - после перезагрузки элемент показывает новое значение;
//   - поля схемы, которые сценарий не сохранил из карточки, он ищет в «Все параметры» (запасной путь: элементы с подписью
//     этих полей) и сверяет итог со списком fields-untested.json (только набор demo): inAll — сохраняет только
//     «Все параметры», nowhere — не сохраняет никто.
// Что консоль меняет, сценарий возвращает (api.keep до того, как запрос дойдёт до сервера). Удаление, перенос и команду
// устройству он не пропускает к серверу. Идёт ночью («Карта тестов», GOALS_FIELDS=1): на каждый push — нет.

/** GOALS_FIELDS=1 — проверить, GOALS_FIELDS=write — ещё переписать fields-untested.json (с GOALS_PARTS=1). */
const RUN = process.env["GOALS_FIELDS"] ?? "";
const PARTS = Number(process.env["GOALS_PARTS"] ?? 6);
/** Виды, у которых проверка дольше всех (замер 2026-12-23: 318 и 160 с из 1225 на всех): у каждого свой тест, и он идёт
 * раньше частей — иначе ночной прогон ждёт его один. Запись списка (write) идёт одним тестом: там их нет. */
const ALONE = RUN === "write" ? [] : ["subdet", "archive.local"];
/** Разобрать один вид: GOALS_KIND=volume (через запятую — несколько); итог печатает каждую ошибку целиком. */
const ONLY = process.env["GOALS_KIND"]?.split(",") ?? null;
const UNTESTED = path.join(import.meta.dirname, "fields-untested.json");
/** Вкладки, которые меняют не объект: живое видео, поворотное устройство, права ролей. Их проверяют свои цели. */
const OTHER_TABS = new Set(["view", "ptz", "acc"]);
/** Виды, у которых набор полей в карточке зависит от свойства объекта: по объекту на каждое его значение. */
const VARIANTS: Record<string, string> = { subdet: "subdetectorKind" };
/** Элементов на вид не больше: карточка, которая раскрывает новые поля без конца, не держит прогон. */
const MAX = 150;
/** Ошибки консоли, которые сценарий уже нашёл: «вид|подпись» (в «Все параметры» — «вид («Все параметры»)|подпись») →
 * начало текста ошибки и что не так. Элемент должен падать именно так; прошёл — ошибку исправили, строку снимите. */
const KNOWN: Record<string, { fails: string; why: string }> = {
  "server («Все параметры»)|Не переходить на летнее время": {
    fails: "план не применить: Сервер не принял правку",
    why: "у сервера на Linux этого поля нет, а «Все параметры» его предлагают (docs/ideas.md, И-59)",
  },
};

/** След шагов для разбора: GOALS_DEBUG=1 — каждый элемент, его правка и итог, снимки при ошибке. */
function debug(...what: unknown[]) {
  if (process.env["GOALS_DEBUG"]) console.log(...what);
}

/** Поля, которые сервер не хранит: их не возвращают. */
const TRANSIENT = new Set(["confirmShrinkBytes"]);
const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
/** Правка назад: прежние значения ровно тех полей и частей объекта, которые пишет правка; null — поля не было.
 * Весь объект целиком назад не пишут: в нём бывают части только для чтения (webServer.onvifEnabled). */
function before(patch: Record<string, unknown>, was: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(patch)
      .filter(([k]) => !TRANSIENT.has(k))
      .map(([k, v]) => {
        const old = was[k];
        return [k, isObject(v) && isObject(old) ? before(v, old) : (old ?? null)];
      }),
  );
}

/** Слово у подписи поля, которое правка изменила (sections.changed). */
const CHANGED = "изменено";

interface Prop {
  type?: string | string[];
  enum?: unknown[];
  readOnly?: boolean;
  writeOnly?: boolean;
  format?: string;
  const?: unknown;
  pattern?: string;
  maxLength?: number;
  "x-hidden"?: boolean;
  "x-dev"?: boolean;
  "x-future"?: boolean;
  "x-immutable"?: boolean;
  "x-transient"?: boolean;
  "x-ui-widget"?: string;
  "x-label"?: string | { key?: string; text?: string } | null;
  default?: unknown;
  title?: string | null;
}
type Props = Record<string, Prop>;
interface KindFull {
  kind: string;
  label: string | { text?: string };
  schemaPerUnit?: boolean;
  schema?: { properties?: Props };
}
interface Rule {
  id: string;
  name?: string;
  version: string;
}
/** Шаг операции консоли (OperationItemRequest). */
interface Item {
  uid: string;
  patch?: { name?: string; properties?: Record<string, unknown>; folders?: string[] };
  folders?: string[];
  createUnit?: { kind?: string; name?: string };
  createRule?: { name?: string };
  delete?: boolean;
  move?: unknown;
  action?: string;
}

const ROLES = ["switch", "checkbox", "combobox", "radiogroup", "spinbutton", "textbox"] as const;
/** Элементы, чьё новое значение предлагает сама карточка: вариант списка или радиокнопка, положение переключателя. */
const OFFERED = new Set<string>(["switch", "checkbox", "combobox", "radiogroup"]);
type Role = (typeof ROLES)[number];
/** Элемент карточки: вкладка, роль, подпись и номер среди одинаковых. */
interface Ctl {
  tab: string;
  role: Role;
  name: string;
  nth: number;
  disabled: boolean;
}
const keyOf = (c: Ctl) => `${c.tab}|${c.role}|${c.name}|${String(c.nth)}`;
const said = (c: Ctl) => `«${c.name}»${c.tab ? ` (вкладка «${c.tab}»)` : ""}`;

/** Поля схемы, которые карточка может сохранить простым элементом: текст, число, да/нет, вариант. Секрет (writeOnly)
 * сервер не возвращает, у списка с одним вариантом другого значения нет: сверить их нечем. */
function scalarFields(props: Props): string[] {
  return Object.entries(props)
    .filter(([, p]) => {
      if (p.readOnly || p["x-hidden"] || p["x-dev"] || p["x-future"] || p["x-immutable"] || p["x-transient"])
        return false;
      if (p.const !== undefined || p.writeOnly || p.format === "password" || p["x-ui-widget"]) return false;
      if (p.enum && p.enum.length < 2) return false;
      const types = [p.type ?? []].flat().filter((t) => t !== "null");
      return (
        p.enum !== undefined ||
        (types.length === 1 && ["string", "integer", "number", "boolean"].includes(types[0] ?? ""))
      );
    })
    .map(([name]) => name)
    .sort();
}

/** Тексты консоли: подпись поля в «Все параметры» — по словарю, как в форме по схеме (form/useFieldText.ts). */
const RU = JSON.parse(readFileSync(path.join(import.meta.dirname, "../../lang/ru.json"), "utf8")) as Record<
  string,
  unknown
>;
const word = (key: string | undefined) => {
  const text = key === undefined ? undefined : RU[key];
  return typeof text === "string" ? text : undefined;
};
/** Подпись поля в форме по схеме: x-label по словарю, его текст, title, prop.<поле> по словарю, имя поля. */
function labelOf(name: string, p: Prop | undefined): string {
  const x = p?.["x-label"];
  // Строку вместо {key, text} консоль не читает (core/i18n/useText.ts): тогда — title
  const own = x && typeof x === "object" ? (word(x.key) ?? x.text) : undefined;
  return own || p?.title || word(`prop.${name}`) || name;
}
/** Подпись элемента — подпись поля, за ней может идти единица, «*» обязательного или пояснение. Пробелы — как в имени
 * элемента: подряд — один. «Порт» подходит и к «Порт RTSP»: лишний элемент сценарий только меняет и возвращает */
const squeeze = (text: string) => text.replace(/\s+/g, " ").trim();
const labelled = (ctl: string, label: string) => {
  const [c, l] = [squeeze(ctl), squeeze(label)];
  return c === l || c.startsWith(`${l} `);
};

/** Элементы в снимке доступности: роль, подпись, выключен ли; номер — среди элементов с той же ролью и подписью. */
function scan(snapshot: string, tab: string): Ctl[] {
  const count = new Map<string, number>();
  const out: Ctl[] = [];
  for (const raw of snapshot.split("\n")) {
    // Строку с «: » внутри снимок берёт в кавычки YAML: - 'textbox "Метаданные: пароль папки"'
    const quoted = /^(\s*- )'((?:[^']|'')*)'(.*)$/.exec(raw);
    const line = quoted ? `${quoted[1] ?? ""}${(quoted[2] ?? "").replaceAll("''", "'")}${quoted[3] ?? ""}` : raw;
    const m = /^\s*- (switch|checkbox|combobox|radiogroup|spinbutton|textbox)(?: "((?:[^"\\]|\\.)*)")?(.*)$/.exec(line);
    const role = ROLES.find((r) => r === m?.[1]);
    if (!m || !role) continue;
    const name = (m[2] ?? "").replace(/\\(.)/g, "$1");
    const nth = count.get(`${role}|${name}`) ?? 0;
    count.set(`${role}|${name}`, nth + 1);
    out.push({ tab, role, name, nth, disabled: (m[3] ?? "").includes("[disabled]") });
  }
  return out;
}

const main = (page: Page) => page.getByRole("main");
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Элемент по подписи; правка добавляет к ней «изменено» (ChangedMark) — элемент остаётся тем же. */
const at = (page: Page, c: Ctl) =>
  main(page)
    .getByRole(c.role, { name: new RegExp(`^${escape(c.name)}(?: ${CHANGED})?$`) })
    .nth(c.nth);
/** Вкладки карточки: кнопки над ней (роли tab у них нет, как в walk.spec.ts) и вкладки внутри неё. */
const tabsOf = (page: Page) => main(page).locator(".tabs .tab, [role=tab]");
const tabName = async (tab: Locator) => (await tab.innerText()).split("\n")[0]?.trim() ?? "";

/** Элементы вкладки, когда карточка дорисована: два снимка подряд одинаковы. */
async function settled(page: Page, tab: string, own: string): Promise<Ctl[]> {
  // Карточка дорисовывает разделы по ответам сервера: «готова» — когда снимок не меняется 1,2 с
  let prev = "";
  let since = Date.now();
  const until = Date.now() + wait(8_000);
  for (;;) {
    await expand(page, own);
    const snap = await main(page).ariaSnapshot();
    if (snap !== prev) {
      prev = snap;
      since = Date.now();
    } else if (Date.now() - since >= 1_200 && scan(snap, tab).length) return scan(snap, tab);
    if (Date.now() > until) return scan(snap, tab);
    await page.waitForTimeout(300);
  }
}

/** Свёрнутые разделы — раскрыть: поля в них пользователь тоже видит, раскрыв. Так же — строка самого объекта (own — его
 * имя): поддетектор в карточке детектора после смены вкладки снова свёрнут в список. */
async function expand(page: Page, own: string) {
  for (const name of [/^Свернуть или развернуть «/, new RegExp(`^${escape(own)}(?: |$)`)]) {
    const shut = main(page).getByRole("button", { name, expanded: false });
    for (let n = await shut.count(); n > 0; n--)
      await shut
        .first()
        .click({ timeout: wait(2_000) })
        .catch(() => undefined);
  }
}

/** Перейти на вкладку по подписи. Нет вкладки (её убрала правка) — false. */
async function openTab(page: Page, tab: string, own: string) {
  if (!tab) return true;
  // Кнопки вкладок появляются вместе с карточкой: на новой странице их надо дождаться
  await tabsOf(page)
    .first()
    .waitFor({ timeout: wait(10_000) })
    .catch(() => undefined);
  const button = tabsOf(page).filter({ hasText: tab }).first();
  const there = await button.waitFor({ timeout: wait(3_000) }).then(
    () => true,
    () => false,
  );
  if (!there) return false;
  await button.click();
  await expand(page, own);
  return true;
}

/** Сам элемент страницы, а не поиск по подписи: подпись меняется вместе со значением («Включён» → «изменено»). */
type El = ElementHandle<SVGElement | HTMLElement>;

/** Откуда у радиокнопки подпись: своя (aria-label), подписи поля ввода (label) или текст кнопки */
interface Radio {
  textContent: string | null;
  labels?: Iterable<{ textContent: string | null }> | null;
}
/** Радиокнопки группы: подпись, выбрана ли, можно ли выбрать */
async function radios(el: El) {
  const all: { el: El; name: string; on: boolean; off: boolean }[] = [];
  const found = (await el.$$("css=[role=radio], input[type=radio]")) as El[];
  for (const r of found) {
    const text = await r.evaluate((x) => {
      const radio = x as unknown as Radio;
      return Array.from(radio.labels ?? [radio], (l) => l.textContent ?? "").join(" ");
    });
    const name = squeeze((await r.getAttribute("aria-label")) ?? text);
    all.push({ el: r, name, on: await r.isChecked(), off: await r.isDisabled() });
  }
  return all;
}

/** Значение элемента так, как его видит пользователь. */
async function read(el: El, role: Role): Promise<string> {
  if (role === "radiogroup") return (await radios(el)).find((r) => r.on)?.name ?? "";
  if (role === "switch" || role === "checkbox") return String(await el.isChecked());
  if (role === "combobox") return (await (await el.$("option:checked"))?.textContent()) ?? "";
  return el.inputValue();
}

/** Другое допустимое значение текста: адрес — соседний, число — на единицу больше, текст — с меткой цели. */
function another(was: string, tag: string, max: number): string {
  const ip = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(was);
  if (ip) return `${ip[1] ?? ""}.${ip[2] ?? ""}.${ip[3] ?? ""}.${String((Number(ip[4]) % 253) + 1)}`;
  const mac = /^((?:[0-9A-Fa-f]{2}[:-]){5})([0-9A-Fa-f]{2})$/.exec(was);
  if (mac)
    return `${mac[1] ?? ""}${((parseInt(mac[2] ?? "0", 16) + 1) % 256).toString(16).padStart(2, "0").toUpperCase()}`;
  if (/^\d+$/.test(was)) return String(Number(was) + 1);
  // Размер кадра: соседнего у камеры может не быть, эти есть почти у всех
  if (/^\d+x\d+$/.test(was)) return was === "1280x720" ? "1920x1080" : "1280x720";
  const color = /^#([0-9a-f]{6})$/i.exec(was);
  if (color) return `#${((parseInt(color[1] ?? "0", 16) + 1) % 0x1000000).toString(16).padStart(6, "0")}`;
  if (/^[a-z]+:\/\/\S+$/i.test(was)) return `${was.replace(/\/+$/, "")}/g${tag}`;
  const text = was ? `${was} ${tag}` : `g${tag}`;
  return text.length <= max ? text : `g${tag}`.slice(0, max);
}

/** Готовые значения для полей с образцом (pattern): метка цели к нему не подойдёт */
const SAMPLES = ["#3366CC"];
/** Поменять элемент; ответ — что он должен показывать после применения, или причина, почему не поменять. */
async function change(
  el: El,
  c: Ctl,
  was: string,
  tag: string,
  /** Число, которое не годится: значение поля по умолчанию — пустое поле с ним уже равно, правки не будет */
  avoid?: string,
  /** Образец поля (pattern схемы): текст, который к нему не подходит, не примет и сервер */
  pattern?: string,
): Promise<{ want: string } | { skip: string }> {
  if (c.role === "radiogroup") {
    const next = (await radios(el)).find((r) => !r.on && !r.off);
    if (!next) return { skip: "у группы нет другого варианта" };
    await next.el.click({ timeout: wait(15_000) });
    return { want: next.name };
  }
  if (c.role === "switch" || c.role === "checkbox") {
    // Уведомление «Применено» с «Отменить» лежит поверх низа страницы и уходит само: дождаться
    await el.click({ timeout: wait(15_000) });
    return { want: String(was !== "true") };
  }
  if (c.role === "combobox") {
    // Обычный список (select) — со своими вариантами; у списка с поиском их нет, варианты он показывает отдельно
    const all = await el.$$("option");
    if (!all.length) return { skip: "список с поиском — не проверено" };
    const options: string[] = [];
    for (const o of all)
      if ((await o.getAttribute("disabled")) === null && (await o.getAttribute("value")) !== "")
        options.push((await o.textContent()) ?? "");
    const next = options.find((o) => o !== was);
    if (next === undefined) return { skip: "у списка нет другого варианта" };
    await el.selectOption({ label: next });
    return { want: next };
  }
  if ((await el.getAttribute("type")) === "password") return { skip: "пароль — сервер его не возвращает" };
  if (c.role === "spinbutton") {
    const attr = async (name: string) => {
      const v = await el.getAttribute(name);
      return v === null || v === "" ? null : Number(v);
    };
    const [min, max, raw] = [await attr("min"), await attr("max"), await attr("step")];
    // step="any" — шаг любой: берём 1
    const step = raw !== null && Number.isFinite(raw) && raw > 0 ? raw : 1;
    const cur = was === "" ? (min ?? 0) : Number(was.replace(",", ".").replace(/\s/g, ""));
    let next = cur + step;
    if (avoid !== undefined && String(Number(next.toFixed(6))) === avoid) next += step;
    if (max !== null && next > max) next = cur - step;
    if ((min !== null && next < min) || !Number.isFinite(next))
      return { skip: `нет другого числа в [${String(min)}, ${String(max)}]` };
    const text = String(Number(next.toFixed(6)));
    await el.fill(text);
    await el.press("Tab");
    return { want: text };
  }
  const max = Number((await el.getAttribute("maxlength")) ?? 200);
  const free = another(was, tag, max > 0 ? max : 200);
  const fits = (x: string) => !pattern || (x !== was && new RegExp(pattern, "u").test(x));
  const text = [free, ...SAMPLES].find(fits) ?? free;
  await el.fill(text);
  await el.press("Tab");
  return { want: text };
}

/** Вернуть элемент, как был: правка не пошла в план или значение не принято. Элемент перерисован — найти снова. */
async function restoreAt(page: Page, el: El, c: Ctl, was: string) {
  try {
    await restore(el, c, was);
  } catch {
    const again = await at(page, c)
      .elementHandle({ timeout: wait(5_000) })
      .catch(() => null);
    if (again) await restore(again, c, was);
  }
}
async function restore(el: El, c: Ctl, was: string) {
  if (c.role === "radiogroup") {
    const old = (await radios(el)).find((r) => r.name === was);
    if (old && !old.on) await old.el.click();
  } else if (c.role === "switch" || c.role === "checkbox") {
    if ((await read(el, c.role)) !== was) await el.click();
  } else if (c.role === "combobox") {
    // Пункт-подсказка («+ Добавить в папку…»: hidden, без значения) человек не выберет; выбор его — пустая правка.
    // Такой список после выбора возвращается к подсказке сам
    for (const o of await el.$$("option"))
      if ((await o.textContent())?.trim() === was.trim()) {
        if ((await o.getAttribute("hidden")) === null && (await o.getAttribute("value")) !== "")
          await el.selectOption({ label: was }).catch(() => undefined);
        break;
      }
  } else {
    await el.fill(was);
    await el.press("Tab");
  }
}

/** Сервер хранит правку (JSON Merge Patch): у объекта — каждое поле правки, null — поля нет. more — в строках списка
 * сервер мог добавить своё (состояние и глубину дополнительного архива); уборке нужен список точь-в-точь. */
function holds(stored: unknown, patch: unknown, more = false): boolean {
  if (patch === null) return stored === null || stored === undefined;
  if (typeof patch === "object" && !Array.isArray(patch))
    return (
      typeof stored === "object" &&
      stored !== null &&
      Object.entries(patch).every(([k, v]) => holds((stored as Record<string, unknown>)[k], v, more))
    );
  if (more && Array.isArray(patch) && Array.isArray(stored))
    return stored.length === patch.length && patch.every((v, i) => holds(stored[i], v, more));
  return JSON.stringify(stored) === JSON.stringify(patch);
}
/** Запросы, которые ничего не меняют: поток событий, проверка значений, наблюдение за архивом, отчёты стенда,
 * разбор строк кассы (`pos.parse`: «команда ничего не сохраняет», api/profiles/vms.pos.json), поиск томов с записями
 * (`findVolumes`: карточка тома спрашивает о папке, куда его переносят), папки и диски сервера (`files.list`). */
const PASSIVE =
  /^\/(stream\/[^/]+\/watch|units\/validate|units\/[^/]+\/actions\/(pos\.parse|files\.list)|kinds\/[^/]+\/actions\/findVolumes|exports\/check|archive-watches(\/.*)?|__.*)$/;

interface Linked {
  name: string;
  parentId: string | null;
  status?: { link?: string } | null;
}
/** Объект или его родитель (сервер) без связи: имя того, кто без связи; всё на связи — "". Правку такого объекта
 * система не примет (SERVER_OFFLINE), это не ошибка карточки. */
async function offline(api: Api, uid: string, seen = new Map<string, string>()): Promise<string> {
  const known = seen.get(uid);
  if (known !== undefined) return known;
  const unit = await api.get<Linked>(`/units/${encodeURIComponent(uid)}`).catch(() => null);
  const own = unit?.status?.link === "offline" ? unit.name : "";
  const found = own || (unit?.parentId && !unit.parentId.includes(":") ? await offline(api, unit.parentId, seen) : "");
  seen.set(uid, found);
  return found;
}

/** Сторож запросов страницы: пишет только правку объектов, и только после api.keep; остальное не доходит до сервера. */
class Guard {
  /** Шаги правок, которые ушли на сервер, с последнего reset */
  items: Item[] = [];
  /** Что сторож не пустил, с последнего reset */
  blocked: string[] = [];
  /** Ответы сервера на правки, с последнего reset */
  answers: { status: number; body: string }[] = [];
  /** Вложенные и правила объекта, которые появились за время шага сценария: их создала цепочка шага (консоль
   * или сервер в ответ на правку). Уборка снимает только их: на чужом сервере работают и люди */
  readonly mine = new Set<string>();
  private known = new Set<string>();
  private readonly api: Api;
  private readonly unit: Unit;
  private readonly props: Props;
  private readonly rulesToo: boolean;
  private readonly links = new Map<string, string>();

  constructor(api: Api, unit: Unit, props: Props, rulesToo: boolean) {
    this.api = api;
    this.unit = unit;
    this.props = props;
    this.rulesToo = rulesToo;
  }
  private async around(): Promise<string[]> {
    const kids = await this.api.units(`parentId=${encodeURIComponent(this.unit.uid)}&limit=500`);
    const rules = this.rulesToo ? (await this.api.get<{ items: Rule[] }>("/rules")).items : [];
    return [
      ...kids.map((u) => u.uid),
      ...rules.filter((r) => JSON.stringify(r).includes(this.unit.uid)).map((r) => r.id),
    ];
  }
  /** До шага: всё, что есть сейчас, — не наше. */
  async mark() {
    this.known = new Set(await this.around());
  }
  /** После шага: то, что появилось с отметки, — наше. */
  async claim() {
    for (const id of await this.around())
      if (!this.known.has(id)) {
        this.mine.add(id);
        this.known.add(id);
      }
  }
  reset() {
    this.items = [];
    this.blocked = [];
    this.answers = [];
  }
  async attach(page: Page) {
    await page.route(
      (url) => url.origin === new URL(this.api.url).origin,
      (route) => this.handle(route),
    );
  }
  private async block(route: Route, why: string) {
    this.blocked.push(why);
    await route.fulfill({
      status: 422,
      contentType: "application/problem+json",
      body: JSON.stringify({ code: "VALIDATION_FAILED", message: `Сценарий не пустил: ${why}` }),
    });
  }
  /** Значение, которое схема поля не примет: генератор сценария ошибся, а не консоль. */
  private wrong(prop: string, value: unknown) {
    const p = this.props[prop];
    if (!p || typeof value !== "string") return "";
    if (p.maxLength !== undefined && value.length > p.maxLength) return `длиннее ${String(p.maxLength)}`;
    try {
      if (p.pattern && !new RegExp(p.pattern, "u").test(value)) return `не по образцу ${p.pattern}`;
    } catch {
      return "";
    }
    return "";
  }
  private async handle(route: Route) {
    const req = route.request();
    const { pathname } = new URL(req.url());
    // Чтение и запросы, которые ничего не меняют: поток событий, проверка, наблюдение за архивом, отчёты стенда
    if (!["POST", "PUT", "PATCH", "DELETE"].includes(req.method()) || PASSIVE.test(pathname)) return route.fallback();
    // Живое видео в предпросмотре карточки (startUnitLive): раздача, а не настройка
    if (req.method() === "POST" && /^\/units\/[^/]+\/live$/.test(pathname)) return route.fallback();
    const body: unknown = req.postDataJSON();
    if (req.method() === "PATCH" && /^\/units\/[^/]+$/.test(pathname)) {
      const uid = decodeURIComponent(pathname.slice("/units/".length));
      const patch = (body ?? {}) as Item["patch"];
      return this.pass(route, [{ uid, patch: patch ?? {} }]);
    }
    if (req.method() === "POST" && pathname === "/operations") {
      const items = ((body ?? {}) as { items?: Item[] }).items ?? [];
      const bad = items.find((i) => i.delete || i.move !== undefined || i.action);
      if (bad)
        return this.block(route, `шаг ${bad.delete ? "удаления" : bad.action ? `команды ${bad.action}` : "переноса"}`);
      const foreignChild = items.find((i) => (i.createUnit || i.createRule) && i.uid !== this.unit.uid);
      if (foreignChild) return this.block(route, `создание у другого объекта (${foreignChild.uid})`);
      return this.pass(route, items);
    }
    return this.block(route, `запрос не к объекту: ${req.method()} ${pathname}`);
  }
  private async keep(uid: string, patch: NonNullable<Item["patch"]>) {
    const was = await this.api.unit(uid);
    const properties = before(patch.properties ?? {}, was.properties);
    // Меньший объём тома или карты сервер принимает только с подтверждением, равным новому объёму (контракт, volume)
    if (uid === this.unit.uid && "confirmShrinkBytes" in this.props && typeof properties["sizeBytes"] === "number")
      properties["confirmShrinkBytes"] = properties["sizeBytes"];
    const name = patch.name === undefined ? {} : { name: was.name };
    if (!Object.keys(properties).length && !("name" in name)) return;
    this.api.undo(`вернуть «${was.name}»: ${Object.keys(properties).join(", ")}`, async () => {
      // Правка не дошла (сервер отказал) — возвращать нечего
      const now = await this.api.unit(uid);
      const back = Object.fromEntries(
        Object.entries(properties).filter(([k, v]) => k === "confirmShrinkBytes" || !holds(now.properties[k], v)),
      );
      const renamed = "name" in name && now.name !== was.name;
      if (!renamed && !Object.keys(back).some((k) => k !== "confirmShrinkBytes")) return;
      await this.api.patch(uid, {
        ...(renamed ? name : {}),
        ...(Object.keys(back).length ? { properties: back } : {}),
      });
    });
  }
  private async pass(route: Route, items: Item[]) {
    // Объект без связи правку не примет («сервер не отвечает»): это не ошибка консоли
    for (const uid of new Set(items.map((i) => i.uid))) {
      const lost = await offline(this.api, uid, this.links);
      if (lost) return this.block(route, `«${lost}» без связи`);
    }
    for (const item of items)
      for (const [prop, value] of Object.entries(item.patch?.properties ?? {})) {
        const why = item.uid === this.unit.uid ? this.wrong(prop, value) : "";
        if (why) return this.block(route, `значение сценария не по схеме: ${prop} ${why}`);
      }
    // Вернуть после теста то, что правка меняет: состояние читаем, пока запрос не дошёл до сервера
    for (const item of items) {
      if (item.patch) await this.keep(item.uid, item.patch);
      // Папки приходят и шагом folders, и полем правки (UnitPatch.folders)
      if (item.folders || item.patch?.folders) await this.api.keepFolders(item.uid);
    }
    this.items.push(...items);
    const res = await route.fetch();
    this.answers.push({ status: res.status(), body: await res.text() });
    await this.claim();
    await route.fulfill({ response: res });
  }
}

/** Применить план. Ответ: применён, его нет, сторож не пустил или сервер отказал (текст ошибки). */
async function apply(
  page: Page,
  guard: Guard,
): Promise<
  "applied" | "none" | "blocked" | { refused: string; server?: true } | { error: string } | { window: string }
> {
  const show = page.getByRole("button", { name: /^Показать план \([1-9]/ });
  const dialog = page.getByRole("dialog");
  if (
    !(await show
      .or(dialog)
      .first()
      .waitFor({ timeout: wait(2_000) })
      .then(
        () => true,
        () => false,
      ))
  )
    return "none";
  // Элемент открыл своё окно (подтверждение, выбор): его путь — не правка поля, сценарий окно закрывает
  if (await dialog.count()) return { window: (await dialog.first().innerText()).split("\n")[0]?.trim() ?? "" };
  // Кнопка не нажимается: ошибка ввода на странице (disabled) или прошлая операция ещё идёт (aria-busy).
  // Подсказка кнопки (title) говорит, что именно (CardFoot.tsx)
  const stuck = async () =>
    (await show.getAttribute("disabled")) !== null
      ? "disabled"
      : (await show.getAttribute("aria-busy")) === "true"
        ? "busy"
        : "";
  await expect
    .poll(stuck, { timeout: wait(10_000) })
    .toBe("")
    .catch(() => undefined);
  const why = await stuck();
  if (why) {
    const title = (await show.getAttribute("title")) ?? "";
    if (why === "disabled") return { refused: title || "страница нашла ошибку ввода" };
    return { error: `«Показать план» не нажимается: ${title || "кнопка занята"}` };
  }
  // Отказ сервера окно плана показывает у себя (ниже, stop). Само оно закрывается, когда план не пускает карточка или
  // идёт операция: причину пишет уведомление (PlanDialog.tsx)
  const toasts = page.locator("#tst .toast-i");
  const earlier = await toasts.allInnerTexts();
  await show.click();
  const go = page.getByRole("dialog").getByRole("button", { name: /^Применить \([1-9]/ });
  // Ждём «Применить» или новое уведомление: оно живёт пару секунд, читать его надо сразу
  let said = "";
  const ready = await expect
    .poll(
      async () => {
        if (await go.count()) return "plan";
        // Новое уведомление — то, которого не было до щелчка (прошлые могут уйти по времени, пока ждём)
        const added = (await toasts.allInnerTexts()).filter((t) => t.trim() && !earlier.includes(t));
        if (!added.length) return "";
        said = added.at(-1) ?? "";
        return "toast";
      },
      { timeout: wait(5_000), intervals: [50, 100, 200] },
    )
    .not.toBe("")
    .then(
      () => true,
      () => false,
    );
  if (!(await go.count())) {
    if (process.env["GOALS_DEBUG"]) await page.screenshot({ path: test.info().outputPath("no-apply.png") });
    // План не открылся, а карточка говорит, что не так: значение сценария карточка не принимает
    const invalid = main(page).locator("[aria-invalid=true]");
    const alert = main(page).getByRole("alert");
    if (ready && said && !(await dialog.count())) {
      const refused = `план не открылся: ${said.replace(/\s+/g, " ")}`;
      // Карточка сама показала ошибку — человек видит, что не так. Не показала — отказал только сервер. Отметку поля
      // карточка ставит по ответу проверки: ждём её чуть-чуть
      const shown = await expect
        .poll(async () => (await invalid.count()) + (await alert.count()), { timeout: wait(1_500) })
        .toBeGreaterThan(0)
        .then(
          () => true,
          () => false,
        );
      return shown ? { refused } : { refused, server: true };
    }
    if (!(await dialog.count()) && ((await invalid.count()) || (await alert.count())))
      return {
        refused: ((await alert.count()) ? await alert.first().innerText() : "поле с ошибкой").replace(/\s+/g, " "),
      };
    const text = (await dialog.count()) ? await dialog.first().innerText() : "окна плана нет";
    await page.keyboard.press("Escape");
    return { error: `в плане нет «Применить»: ${text.replace(/\s+/g, " ").slice(0, 200)}` };
  }
  // План открылся, но не пускает и говорит почему («Выбрать файл нейрофильтра»): карточка поле тоже отметила
  const stop = page.getByRole("dialog").getByRole("alert");
  if (!(await go.isEnabled()) && (await stop.count())) {
    const refused = `план не применить: ${(await stop.first().innerText()).replace(/\s+/g, " ")}`;
    const shown = await expect
      // Окно плана открыто: страница под ним скрыта от ролей, поэтому не main(page)
      .poll(() => page.locator("main :is([aria-invalid=true], [role=alert])").count(), { timeout: wait(1_500) })
      .toBeGreaterThan(0)
      .then(
        () => true,
        () => false,
      );
    // Причина ведёт к полю: фокус встаёт в то, что можно править (docs/design-rules.md, «Черновик → план»)
    const link = stop.getByRole("button").first();
    if (await link.count()) {
      const inField = page.locator(`main :is(input, select, textarea, button, iframe, [tabindex="0"]):focus`);
      const inBlock = page.locator("main :focus");
      await link.click();
      const reached = await inBlock.waitFor({ timeout: wait(10_000) }).then(
        () => true,
        () => false,
      );
      if (!(await inField.count()))
        return {
          error: `щелчок по причине отказа ${reached ? "привёл к блоку, а не к полю" : "никуда не привёл"} (${refused})`,
        };
    }
    return shown ? { refused } : { refused, server: true };
  }
  if (!(await go.isEnabled()))
    return { error: `план не применить: ${(await page.getByRole("dialog").innerText()).slice(0, 200)}` };
  await go.click();
  // Итог — по ответу сервера: «Применено» прошлого элемента может ещё висеть на экране
  await expect
    .poll(() => guard.blocked.length + guard.answers.length, { message: "план ушёл на сервер", timeout: wait(15_000) })
    .toBeGreaterThan(0);
  if (guard.blocked.length) return "blocked";
  const bad = guard.answers.find((a) => a.status >= 400);
  if (bad) return { error: `сервер ответил ${String(bad.status)}: ${bad.body.slice(0, 200)}` };
  // Окно плана закрывается; осталось окно отчёта — шаг не прошёл, его подробности — в текст ошибки
  const closed = await expect(page.getByRole("dialog"))
    .toHaveCount(0)
    .then(
      () => true,
      () => false,
    );
  if (!closed) {
    const text = (await page.getByRole("dialog").first().innerText()).replace(/\s+/g, " ").slice(0, 300);
    await page.keyboard.press("Escape");
    if (text.includes("сервер не отвечает")) return { refused: "сервер объекта не отвечает" };
    return { error: `отчёт: ${text}` };
  }
  return "applied";
}

interface Result {
  ctl: Ctl;
  want: string;
  /** Поля, которые элемент записал: вид.поле — для текста ошибки, uid.поле — для сверки */
  writes: string[];
  keys: string[];
  /** Все записанные значения — текст, число или да/нет: элемент показывает их сам. Список или объект (новая метка в
   * список, часть настройки) элемент не показывает — его сверяет только сервер */
  plain: boolean;
}

/** Поля, которые записали шаги: « (пишет camera.fps, …)» — для текста ошибки; шагов нет — пусто. */
function writtenBy(items: Item[], unit: Unit, kind: KindFull): string {
  const paths = items.flatMap((i) => {
    const target = i.uid === unit.uid ? kind.kind : i.uid;
    return [
      ...(i.patch?.name === undefined ? [] : [`${target}.name`]),
      ...Object.keys(i.patch?.properties ?? {}).map((p) => `${target}.${p}`),
      ...(i.folders || i.patch?.folders ? [`${target}.folders`] : []),
    ];
  });
  return paths.length ? ` (пишет ${paths.join(", ")})` : "";
}

/** Пути листьев значения правки: {webServer:{port:81}} → webServer.port. Список — лист целиком. */
function leaves(prefix: string, value: unknown): string[] {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return [prefix];
  const all = Object.entries(value).flatMap(([k, v]) => leaves(`${prefix}.${k}`, v));
  return all.length ? all : [prefix];
}

/** Меню «Ещё» карточки предлагает «Все параметры»: да — пункт нажат. */
async function allParams(page: Page): Promise<boolean> {
  const more = main(page).getByRole("button", { name: "Ещё", exact: true }).first();
  if (
    !(await more.waitFor({ timeout: wait(10_000) }).then(
      () => true,
      () => false,
    ))
  )
    return false;
  await more.click();
  await expect(page.getByRole("menu")).toBeVisible();
  const item = page.getByRole("menuitem", { name: "Все параметры", exact: true });
  if (await item.count()) {
    await item.click();
    return true;
  }
  await page.keyboard.press("Escape");
  return false;
}

/** Поля схемы, которые не сохранила карточка: inAll — сохранили «Все параметры», nowhere — не сохранил никто. */
interface Left {
  inAll: string[];
  nowhere: string[];
  /** В меню карточки нет «Все параметры» */
  noAll?: true;
}

/** Один вид: все элементы карточки по очереди, потом перезагрузка и сверка; поля, которых карточка не сохранила, — в
 * «Все параметры». */
async function fieldsOf(
  open: (hash: string, prepare: (page: Page) => Promise<void>) => Promise<Page>,
  api: Api,
  kind: KindFull,
  notes: string[],
  failed: string[],
  /** «вид|поле» → подпись поля в «Все параметры»: для текста ошибки */
  labels: Map<string, string>,
  /** Какой объект вида брать (VARIANTS) */
  variant: (u: Unit) => boolean,
  /** Элементы (роль и подпись), которые сохранил прошлый объект вида: у этого их не повторяем */
  checked: Set<string>,
): Promise<Left | null> {
  // Объект со связью: правку объекта, чей сервер не отвечает, система не примет — это не ошибка карточки
  const usable = (await api.units(`kind=${encodeURIComponent(kind.kind)}&limit=50`)).filter(
    (u) => !u.parentId?.startsWith("unalloc:") && !u.denied?.length && variant(u),
  );
  let unit: Unit | undefined;
  for (const u of usable)
    if (!(await offline(api, u.uid))) {
      unit = u;
      break;
    }
  if (!unit) {
    notes.push(`${kind.kind}: на сервере нет объекта — не проверено`);
    return null;
  }
  const props: Props = kind.schemaPerUnit
    ? ((await api.get<{ properties?: Props }>(`/units/${encodeURIComponent(unit.uid)}/schema`)).properties ?? {})
    : (kind.schema?.properties ?? {});
  const rulesToo = await api.can("listRules");
  const guard = new Guard(api, unit, props, rulesToo);
  // Уборка идёт с конца: сначала вернуть поля (api.keep сторожа), потом снять то, что создала цепочка шагов
  const children = () => api.units(`parentId=${encodeURIComponent(unit.uid)}&limit=500`);
  await api.removeNew(
    `вложенные ${kind.kind}`,
    children,
    (u) => u.uid,
    (u) => guard.mine.has(u.uid),
    (fresh) => api.deleteObjects(fresh.map((u) => ({ id: u.uid, version: u.version }))),
  );
  if (rulesToo)
    await api.removeNew(
      `правила ${kind.kind}`,
      async () => (await api.get<{ items: Rule[] }>("/rules")).items,
      (r) => r.id,
      (r) => guard.mine.has(r.id),
      (fresh) => api.deleteObjects(fresh.map((r) => ({ id: r.id, version: r.version }))),
    );
  // Выключение может выключить и вложенные: включённость всего поддерева — тоже вернуть
  const subtree: Unit[] = [];
  for (let level = [unit.uid]; level.length && subtree.length < 300;) {
    const next: string[] = [];
    for (const uid of level)
      for (const child of await api.units(`parentId=${encodeURIComponent(uid)}&limit=500`)) {
        subtree.push(child);
        next.push(child.uid);
      }
    level = next;
  }
  for (const child of subtree)
    if (typeof child.properties["enabled"] === "boolean") await api.keep(child.uid, ["enabled"]);
  await api.keep(unit.uid);

  const card = `#node=${encodeURIComponent(unit.uid)}`;
  /** Поля объекта, которые сохранил хоть один элемент */
  const covered = new Set<string>();
  /** Один обход: элементы на каждой вкладке страницы hash, которые берёт wanted, пока не enough; потом перезагрузка и
   * сверка. who — вид и место для текстов; field — какое поле элемент должен писать (тогда правка, которая не дошла до
   * плана, — ошибка). Возвращает подписи элементов, которые видел (все и те, что можно менять), и элементы, которые
   * сохранил */
  const walk = async (
    hash: string,
    who: string,
    wanted: (c: Ctl) => boolean,
    enough: () => boolean,
    ready: (page: Page) => Promise<void> = () => Promise.resolve(),
    /** Поле, которое элемент должен писать (exact — подпись совпала точно, а не только началом) */
    field: (c: Ctl) => { name: string; exact: boolean } | undefined = () => undefined,
  ) => {
    const seen = new Set<string>();
    const editable = new Set<string>();
    const fresh = async () => {
      const page = await open(hash, (p) => guard.attach(p));
      await expect(main(page)).toBeVisible();
      await ready(page);
      return page;
    };
    let page = await fresh();
    // Вкладки появляются вместе с карточкой: сначала дождаться её
    await settled(page, "", unit.name);
    const tabs: string[] = [];
    for (const tab of await tabsOf(page).all()) {
      const name = await tabName(tab);
      if (!name || tabs.includes(name)) continue;
      await tab.click();
      const id = new URLSearchParams(new URL(page.url()).hash.slice(1)).get("tab") ?? "";
      if (!OTHER_TABS.has(id)) tabs.push(name);
    }
    if (!tabs.length) tabs.push("");
    debug(who, "вкладки", tabs);

    const done = new Set<string>();
    const results: Result[] = [];
    /** Кто последним писал поле объекта: сверка после перезагрузки — только у последнего */
    const last = new Map<string, string>();
    /** Элементы, которые обход менял: предел MAX — на них, а не на пропущенные */
    let tried = 0;
    /** Первый элемент списка, который обход ещё не видел и берёт; выключенные и ненужные — сразу в done */
    const pick = (list: Ctl[]) => {
      for (const c of list) {
        if (done.has(keyOf(c))) continue;
        seen.add(c.name);
        if (!c.disabled) editable.add(c.name);
        if (!c.disabled && wanted(c)) return c;
        done.add(keyOf(c));
      }
      return undefined;
    };
    for (const tab of tabs)
      for (;;) {
        if (tried >= MAX || enough()) break;
        // Окно, которое осталось открытым, делает карточку под ним недоступной: закрыть, не вышло — новая вкладка
        if (await page.getByRole("dialog").count()) {
          await page.keyboard.press("Escape");
          if (await page.getByRole("dialog").count()) page = await fresh();
        }
        if (!(await openTab(page, tab, unit.name))) break;
        // Сначала — снимок как есть; новых элементов нет — ждём, пока карточка дорисуется, и смотрим ещё раз
        const ctl = pick(scan(await main(page).ariaSnapshot(), tab)) ?? pick(await settled(page, tab, unit.name));
        if (!ctl) break;
        done.add(keyOf(ctl));
        tried++;
        debug(who, JSON.stringify(ctl));
        if (!ctl.name) {
          notes.push(`${who}: элемент без подписи (${ctl.role}) на вкладке «${tab}» — не проверено`);
          continue;
        }
        // Имя объекта проверяет Ц-3 (rename-enable.spec.ts)
        if (ctl.role === "textbox" && ctl.name === "Имя") continue;
        // Поле — до правки: после неё поле уже сохранено, и подпись подойдёт к следующему
        const expected = field(ctl);
        // Карточка могла перерисоваться между снимком и поиском: элемент, который пропал, ищем ещё раз
        let el: El | null = null;
        for (let attempt = 0; attempt < 2 && !el; attempt++) {
          const got = await at(page, ctl)
            .elementHandle({ timeout: wait(5_000) })
            .catch(() => null);
          if (!got) break;
          const editable = await got.isEditable().catch(() => undefined);
          if (editable === false) break;
          if (editable) el = got;
        }
        if (!el) {
          // В «Все параметры» элемент нужен для поля: сказать, что поле не проверено
          if (expected)
            notes.push(`${who}: ${said(ctl)} — элемент не найден или не меняется, поле ${expected.name} не проверено`);
          continue;
        }
        // Шаги этого элемента — с чистого листа: правка, которая уходит на сервер сразу, тоже его
        guard.reset();
        await guard.mark();
        try {
          // Прошлая правка могла перерисовать раздел, пока элемент меняют: тогда — найти его снова и ещё раз
          let was = "";
          const attempt = async (handle: El) => {
            was = await read(handle, ctl.role);
            const own = expected === undefined ? undefined : props[expected.name];
            const usual = own?.default;
            return change(
              handle,
              ctl,
              was,
              api.tag,
              typeof usual === "number" ? String(usual) : undefined,
              own?.pattern,
            );
          };
          const changed = await attempt(el).catch(async (e: unknown) => {
            if (!String(e).includes("not attached")) throw e;
            el = await at(page, ctl).elementHandle({ timeout: wait(5_000) });
            return attempt(el);
          });
          if ("skip" in changed) {
            notes.push(`${who}: ${said(ctl)} — ${changed.skip}`);
            continue;
          }
          const invalid = await el
            .getAttribute("aria-invalid")
            .catch(() => at(page, ctl).getAttribute("aria-invalid", { timeout: wait(5_000) }));
          if (invalid === "true") {
            notes.push(`${who}: ${said(ctl)} не принял «${changed.want}» — не проверено`);
            await restoreAt(page, el, ctl, was);
            continue;
          }
          const outcome = await apply(page, guard);
          // Сервер мог создать вложенное или правило после ответа: что появилось за шаг — его
          await guard.claim();
          debug(
            who,
            ctl.name,
            was,
            JSON.stringify(changed),
            JSON.stringify(outcome),
            guard.blocked.join("; "),
            JSON.stringify(guard.items),
          );
          if (outcome === "none" && !guard.items.length) {
            // В «Все параметры» элементов вида нет: правка поля, которая не дошла до плана, — ошибка формы
            if (expected)
              failed.push(`${who}: ${said(ctl)} → «${changed.want}» — правка не попала в план (поле ${expected.name})`);
            // Правка не пошла в план: элемент меняет вид карточки, а не объект (фильтр, единица, выбор строк).
            // Заметка: так же выглядит и поле, которое перестало попадать в черновик
            else notes.push(`${who}: ${said(ctl)} → «${changed.want}» — правки нет: элемент вида, не проверено`);
            await restoreAt(page, el, ctl, was);
            continue;
          }
          if (outcome === "blocked") {
            notes.push(`${who}: ${said(ctl)} — ${guard.blocked.join("; ")} — не проверено`);
            page = await fresh();
            continue;
          }
          const known = KNOWN[`${who}|${ctl.name}`];
          const text =
            typeof outcome !== "object"
              ? ""
              : "error" in outcome
                ? outcome.error
                : "refused" in outcome
                  ? outcome.refused
                  : "";
          if (known && text.startsWith(known.fails)) {
            notes.push(`${who}: ${said(ctl)} — известная ошибка: ${known.why}`);
            page = await fresh();
            continue;
          }
          const otherwise = () =>
            (strict ? failed : notes).push(
              `${who}: ${said(ctl)} — в KNOWN, а прошёл иначе («${text || (typeof outcome === "string" ? outcome : "")}»): исправили? Снимите строку`,
            );
          // Известную ошибку, которую видно только по серверу (сверка ниже), проверяем после сверки
          if (known && typeof outcome === "object") otherwise();
          if (typeof outcome === "object" && "refused" in outcome) {
            // Значение из самой карточки (вариант списка, переключатель) сервер не принял, а карточка не сказала почему —
            // ошибка консоли. Текст и число придумал сценарий: отказ — заметка
            if (outcome.server && OFFERED.has(ctl.role))
              failed.push(`${who}: ${said(ctl)} → «${changed.want}»: значение из карточки — ${outcome.refused}`);
            else notes.push(`${who}: ${said(ctl)} → «${changed.want}»: карточка не приняла — ${outcome.refused}`);
            page = await fresh();
            continue;
          }
          if (typeof outcome === "object" && "window" in outcome) {
            notes.push(`${who}: ${said(ctl)} открыл окно «${outcome.window}» — не проверено`);
            await page.keyboard.press("Escape");
            if (await page.getByRole("dialog").count()) page = await fresh();
            else await restoreAt(page, el, ctl, was);
            continue;
          }
          if (typeof outcome === "object") {
            if (process.env["GOALS_DEBUG"])
              await page.screenshot({ path: test.info().outputPath(`${kind.kind}-${String(done.size)}.png`) });
            failed.push(
              `${who}: ${said(ctl)} → «${changed.want}»: ${outcome.error}${writtenBy(guard.items, unit, kind)}`,
            );
            page = await fresh();
            continue;
          }
          if (outcome === "none") notes.push(`${who}: ${said(ctl)} пишет на сервер сразу, без плана`);
          const writes: string[] = [];
          const keys: string[] = [];
          let plain = true;
          for (const item of guard.items) {
            const target = item.uid === unit.uid ? kind.kind : item.uid;
            if (item.patch?.name !== undefined) writes.push(`${target}.name`);
            for (const [prop, value] of Object.entries(item.patch?.properties ?? {})) {
              writes.push(`${target}.${prop}`);
              // Элемент показывает то, что записал, если среди записанного нет списка (новая метка в список — нет)
              for (const leaf of leaves(`${item.uid}.${prop}`, value)) {
                keys.push(leaf);
                last.set(leaf, keyOf(ctl));
              }
              if (JSON.stringify(value).includes("[")) plain = false;
              await expect
                .poll(async () => holds((await api.unit(item.uid)).properties[prop], value, true), {
                  message: `${who}: ${said(ctl)} — сервер хранит ${target}.${prop} = ${JSON.stringify(value)}`,
                })
                .toBe(true);
              // Сохранено — то, что сервер сохранил
              if (item.uid === unit.uid) covered.add(prop);
            }
          }
          if (!writes.length && guard.items.length) notes.push(`${who}: ${said(ctl)} — шаг без полей объекта`);
          results.push({ ctl, want: changed.want, writes, keys, plain });
          // Элемент с подписью поля пишет поле, к подписи которого его имя не подходит, — форма путает поля. «Порт RTSP»
          // подходит к «Порт» началом, но пишет своё поле «Порт RTSP»; два поля «Порт» — тоже не ошибка
          const own = guard.items.flatMap((i) => (i.uid === unit.uid ? Object.keys(i.patch?.properties ?? {}) : []));
          if (
            expected &&
            own.length &&
            !own.includes(expected.name) &&
            !own.some((g) => labelled(ctl.name, labelOf(g, props[g])))
          )
            failed.push(`${who}: ${said(ctl)} пишет ${writes.join(", ")}, а не ${kind.kind}.${expected.name}`);
          if (known) otherwise();
        } catch (e) {
          if (process.env["GOALS_DEBUG"])
            await page.screenshot({ path: test.info().outputPath(`${kind.kind}-${String(done.size)}.png`) });
          const text = e instanceof Error ? e.message : String(e);
          const known = KNOWN[`${who}|${ctl.name}`];
          if (known && text.includes(known.fails)) notes.push(`${who}: ${said(ctl)} — известная ошибка: ${known.why}`);
          else
            failed.push(
              `${who}: ${said(ctl)}${writtenBy(guard.items, unit, kind)}: ${text
                .split("\n")
                .slice(0, ONLY ? 14 : 2)
                .join(" | ")}`,
            );
          page = await fresh();
        }
      }
    if (tried >= MAX) notes.push(`${who}: больше ${String(MAX)} элементов — остальные не проверены`);

    // Перезагрузка: каждый элемент показывает то, что ему задали, если поле после него никто не переписал
    page = await fresh();
    for (const r of results) {
      if (!r.plain || !r.keys.length || r.keys.some((k) => last.get(k) !== keyOf(r.ctl))) continue;
      if (!(await openTab(page, r.ctl.tab, unit.name))) continue;
      const el = await at(page, r.ctl)
        .elementHandle({ timeout: wait(5_000) })
        .catch(() => null);
      if (!el) {
        notes.push(`${who}: ${said(r.ctl)} после перезагрузки не виден — не сверено`);
        continue;
      }
      const got = await read(el, r.ctl.role);
      const number = /^-?\d+([.,]\d+)?$/;
      const same =
        got === r.want ||
        (number.test(got) && number.test(r.want) && Number(got.replace(",", ".")) === Number(r.want.replace(",", ".")));
      if (!same)
        failed.push(`${who}: ${said(r.ctl)} после перезагрузки «${got}», задано «${r.want}» (${r.writes.join(", ")})`);
    }

    await page.close();
    return { seen, editable, saved: results.filter((r) => r.writes.length).map((r) => r.ctl) };
  };

  const first = await walk(
    card,
    kind.kind,
    (c) => !checked.has(`${c.role}|${c.name}`),
    () => false,
  );
  for (const c of first.saved) checked.add(`${c.role}|${c.name}`);
  const left = scalarFields(props).filter((f) => !covered.has(f));
  if (!left.length) return { inAll: [], nowhere: [] };
  // Запасной путь: «Все параметры» из меню карточки, только элементы с подписью полей, которых карточка не сохранила
  const page = await open(card, (p) => guard.attach(p));
  const back = (p: Page) => main(p).getByRole("button", { name: "Вернуться к настройке", exact: true });
  if (!(await allParams(page))) {
    await page.close();
    notes.push(`${kind.kind}: в меню карточки нет «Все параметры» — не сохранены ${left.join(", ")}`);
    return { inAll: [], nowhere: left, noAll: true };
  }
  await expect(back(page), `${kind.kind}: «Все параметры» открылись`).toBeVisible();
  await page.close();
  const names = new Map(left.map((f) => [f, labelOf(f, props[f])]));
  for (const [f, l] of names) labels.set(`${kind.kind}|${f}`, l);
  const fieldOf = (c: Ctl) => {
    const open = [...names].filter(([f, l]) => !covered.has(f) && labelled(c.name, l));
    // Точная подпись (с «*» обязательного) — главнее совпадения началом
    const exact = open.find(([, l]) => [squeeze(l), `${squeeze(l)} *`].includes(squeeze(c.name)));
    const [name] = exact ?? open[0] ?? [];
    return name === undefined ? undefined : { name, exact: exact !== undefined };
  };
  const { seen, editable } = await walk(
    `${card}&form=all`,
    `${kind.kind} («Все параметры»)`,
    (c) => fieldOf(c) !== undefined,
    () => left.every((f) => covered.has(f)),
    async (p) => {
      await expect(back(p), `${kind.kind}: ссылка открыла «Все параметры»`).toBeVisible();
    },
    fieldOf,
  );
  for (const [f, l] of names) {
    if (covered.has(f)) continue;
    const there = (set: Set<string>) => [...set].some((name) => labelled(name, l));
    if (!there(seen)) notes.push(`${kind.kind}: поле ${f} — в «Все параметры» нет элемента «${l}»`);
    else if (!there(editable)) notes.push(`${kind.kind}: поле ${f} — в «Все параметры» «${l}» только для чтения`);
    else if (l === f) notes.push(`${kind.kind}: поле ${f} — «Все параметры» подписывают его ключом`);
  }
  return { inAll: left.filter((f) => covered.has(f)), nowhere: left.filter((f) => !covered.has(f)) };
}

/** Поля вида по его объектам (VARIANTS): поле сохранено, если его сохранил хоть один объект. */
function together(all: Left[]): Left {
  const left = [...new Set(all.flatMap((l) => [...l.inAll, ...l.nowhere]))]
    .filter((f) => all.every((l) => l.inAll.includes(f) || l.nowhere.includes(f)))
    .sort();
  const nowhere = left.filter((f) => all.every((l) => l.nowhere.includes(f)));
  const inAll = left.filter((f) => !nowhere.includes(f));
  return { inAll, nowhere, ...(all.some((l) => l.noAll) && { noAll: true }) };
}

const label = (k: KindFull) => (typeof k.label === "string" ? k.label : (k.label.text ?? k.kind));
/** Базовый список: вид → поля схемы, которых карточка не сохранила (Left); null — у вида на сервере нет объекта. */
type Untested = Record<string, Left | null>;
/** Что значит поле в списке: для текста ошибки */
const LISTS = {
  inAll: "карточка не сохраняет, сохраняют только «Все параметры»",
  nowhere: "не сохраняют ни карточка, ни «Все параметры»",
} as const;
const readUntested = (): Untested => {
  try {
    return JSON.parse(readFileSync(UNTESTED, "utf8")) as Untested;
  } catch {
    return {};
  }
};

test.describe("поля каждого вида", () => {
  test.skip(!RUN && !ONLY, "Ц-4 идёт ночью: GOALS_FIELDS=1 (test-map.yml)");
  // Части идут разом: каждая пишет файл целиком, и последняя стёрла бы другие
  if (RUN === "write" && PARTS > 1) throw new Error("GOALS_FIELDS=write — с GOALS_PARTS=1");

  const runs: { title: string; mine: (kind: string, all: string[]) => boolean }[] = [
    ...ALONE.map((kind) => ({ title: `поля карточки: ${kind}`, mine: (k: string) => k === kind })),
    ...Array.from({ length: PARTS }, (_, part) => ({
      title: `поля карточки каждого вида, часть ${String(part + 1)}`,
      mine: (k: string, all: string[]) =>
        !ALONE.includes(k) && all.filter((x) => !ALONE.includes(x)).indexOf(k) % PARTS === part,
    })),
  ];
  for (const { title, mine } of runs)
    test(title, async ({ context, stand, api }) => {
      await api.need("patchUnit", "createOperation");
      const all = (await api.get<{ items: KindFull[] }>("/kinds")).items;
      const names = all.map((k) => k.kind);
      const kinds = all.filter((k) => mine(k.kind, names) && (!ONLY || ONLY.includes(k.kind)));
      // Вид — до 150 с: карточка (камера — около минуты) и «Все параметры»; на CI wait() втрое
      const many = kinds.filter((k) => k.kind in VARIANTS).length;
      test.setTimeout(wait(60_000 + kinds.length * 150_000 + many * 600_000));
      const baseline = readUntested();
      const notes: string[] = [];
      const failed: string[] = [];
      const untested: Untested = {};
      const labels = new Map<string, string>();
      /** Поле с подписью для текста ошибки: «fps («Кадров в секунду»)» */
      const named = (kind: string, f: string) => {
        const l = labels.get(`${kind}|${f}`);
        return l && l !== f ? `${f} («${l}»)` : f;
      };
      for (const kind of kinds)
        await test.step(`${label(kind)} (${kind.kind})`, async () => {
          let page: Page | undefined;
          let first = true;
          const open = async (hash: string, prepare: (p: Page) => Promise<void>) => {
            await page?.close();
            page = await context.newPage();
            await prepare(page);
            await openConsole(page, stand.url, hash, first);
            first = false;
            return page;
          };
          // Свой Api на вид: его правки уборка возвращает сразу после вида, и следующий вид видит исходные данные
          // (хранилище, которое поменял вид archive.*, иначе меняет ответ сервера тому)
          const own = new Api(stand.url, test.info());
          const say = (e: unknown) =>
            failed.push(
              `${kind.kind}: ${(e instanceof Error ? e.message : String(e))
                .split("\n")
                .slice(0, ONLY ? 14 : 2)
                .join(" | ")}`,
            );
          try {
            const by = VARIANTS[kind.kind];
            const values = by
              ? new Set((await own.units(`kind=${kind.kind}&limit=500`)).map((u) => u.properties[by]))
              : [undefined];
            const parts: Left[] = [];
            const checked = new Set<string>();
            for (const value of values) {
              const variant = (u: Unit) => !by || u.properties[by] === value;
              const left = await fieldsOf(open, own, kind, notes, failed, labels, variant, checked);
              if (left) parts.push(left);
            }
            untested[kind.kind] = parts.length ? together(parts) : null;
          } catch (e) {
            say(e);
          } finally {
            await page?.close();
            await own.cleanup().catch(say);
          }
        });
      if (RUN === "write") {
        // Прогон с ошибками (и прерванный) файл не пишет: список был бы неполным
        if (!failed.length) {
          // С GOALS_KIND — только эти виды поверх файла; без него — файл целиком: виды, которых больше нет, уходят
          const all = ONLY ? { ...readUntested(), ...untested } : untested;
          const sorted = Object.fromEntries(
            Object.keys(all)
              .sort()
              .map((k) => [k, all[k]]),
          );
          writeFileSync(UNTESTED, `${JSON.stringify(sorted, null, 1)}\n`);
        }
      } else if (strict)
        for (const kind of kinds) {
          const was: Left | null = baseline[kind.kind] ?? (kind.kind in baseline ? null : { inAll: [], nowhere: [] });
          const now = untested[kind.kind];
          // Ошибку самого вида уже назвал failed
          if (now === undefined) continue;
          if (now === null || was === null) {
            if (now === null && was !== null)
              failed.push(
                `${kind.kind}: на сервере нет объекта вида — набор изменился? (в fields-untested.json — null)`,
              );
            if (now !== null && was === null)
              failed.push(`${kind.kind}: объект вида появился и проверен — снимите null из fields-untested.json`);
            continue;
          }
          // Есть ли «Все параметры», сценарий узнаёт, только когда карточка что-то не сохранила
          if (now.inAll.length + now.nowhere.length && !now.noAll !== !was.noAll)
            failed.push(
              now.noAll
                ? `${kind.kind}: в меню карточки нет «Все параметры», а в fields-untested.json нет noAll`
                : `${kind.kind}: в меню карточки появились «Все параметры» — снимите noAll из fields-untested.json`,
            );
          for (const list of ["inAll", "nowhere"] as const) {
            const other = list === "inAll" ? "nowhere" : "inAll";
            // Поле из другого списка называет сообщение о переносе ниже
            const fresh = now[list].filter((f) => !was[list].includes(f) && !was[other].includes(f));
            if (fresh.length)
              failed.push(
                `${kind.kind}: ${fresh.map((f) => named(kind.kind, f)).join(", ")} — ${LISTS[list]}; в fields-untested.json (${list}) их нет`,
              );
            for (const f of was[list].filter((x) => !now[list].includes(x)))
              failed.push(
                !now[other].includes(f)
                  ? `${kind.kind}: карточка сохраняет ${named(kind.kind, f)} — снимите его из fields-untested.json (${list})`
                  : list === "inAll"
                    ? `${kind.kind}: «Все параметры» перестали сохранять ${named(kind.kind, f)} — ошибка консоли; если так задумано, перенесите его в fields-untested.json из inAll в nowhere`
                    : `${kind.kind}: ${named(kind.kind, f)} теперь сохраняют «Все параметры» — перенесите его в fields-untested.json из nowhere в inAll`,
              );
          }
        }
      else
        for (const [kind, left] of Object.entries(untested)) {
          if (left?.inAll.length) notes.push(`${kind}: ${LISTS.inAll}: ${left.inAll.join(", ")}`);
          if (left?.nowhere.length) notes.push(`${kind}: ${LISTS.nowhere}: ${left.nowhere.join(", ")}`);
        }
      for (const n of notes) test.info().annotations.push({ type: "заметка", description: n });
      expect(failed, "поля карточек: ошибки").toEqual([]);
    });
});
