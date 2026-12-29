import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import type { Locator, Page } from "@playwright/test";
import { Api, expect, foreign, type Kind, openConsole, strict, test, type Unit, wait } from "./goal.ts";

// Ц-6 (docs/tests-reorg.md, раздел 10): действие правила — каждое, которое объявила система. Действия — с сервера цели:
// команды видов с ruleAction (UnitKind.actions) и действия системы (GET /reference → ruleActions). На каждое — своё
// правило, собранное в редакторе: событие, действие, его цель, все поля шага. Поля сценарий находит сам, по кругам: в
// каждом круге у каждого списка — следующее значение, у каждого текста и числа — новое; круги идут, пока не выбраны все
// значения. Проверки каждого круга:
//   - консоль приняла правило и сохранила его включённым (на чужом сервере — выключенным: действие настоящее);
//   - на сервере всё, что ввёл человек, — каждое значение в своём поле; событие, действие и объекты — те, что он выбрал;
//   - после перезагрузки редактор показывает то же самое.
// После кругов: каждое поле действия и каждое значение его списка сохранили хотя бы раз. Чего редактор не даёт задать,
// лежит в rule-actions-untested.json; новое — провал, исчезнувшее — «снимите строку».
// Выполняет ли сервер действие, сценарий не проверяет: это дело сервера.
// Идёт ночью («Карта тестов», GOALS_FIELDS=1), как fields.spec.ts.

/** GOALS_FIELDS=1 — проверить, GOALS_FIELDS=write — ещё переписать rule-actions-untested.json (с GOALS_PARTS=1). */
const RUN = process.env["GOALS_FIELDS"] ?? "";
const PARTS = Number(process.env["GOALS_PARTS"] ?? 4);
/** Разобрать одно действие: GOALS_ACTION="camera · record" или "record" (через запятую — несколько), GOALS_DEBUG=папка —
 * снимок и дерево страницы при ошибке. */
const ONLY = process.env["GOALS_ACTION"]?.split(",") ?? null;
const DEBUG = process.env["GOALS_DEBUG"] ?? "";
const UNTESTED = path.join(import.meta.dirname, "rule-actions-untested.json");

/** Ошибки консоли, которые сценарий уже нашёл: действие → начало текста ошибки и что не так. Действие должно падать
 * именно так; прошло — ошибку исправили, строку снимите. */
const KNOWN: Record<string, { fails: string; why: string }> = {};
/** Действия, для которых на наборе demo нет объекта, и что сценарий о них говорит. Прошло — строку снимите. */
const EMPTY: Record<string, string> = {
  "archive.cloud · replicateFrom": "нет объекта вида archive.cloud",
};
const wordsIn = (file: string) =>
  JSON.parse(readFileSync(path.join(import.meta.dirname, "../..", file), "utf8")) as Record<string, string>;
const RU = { ...wordsIn("lang/ru.json"), ...wordsIn("src/core/i18n/actions.ru.json") };

interface Schema {
  type?: string | string[];
  enum?: unknown[];
  items?: Schema;
  "x-label"?: { text?: string };
}
interface Action {
  /** Как действие называет отчёт: «camera · record», «ntf.email» */
  name: string;
  /** Значение пункта в списке «Добавить действие» */
  option: string;
  /** Вид цели; у действия системы цели нет */
  kind?: string;
  id: string;
  fields: Record<string, Schema>;
}
/** Действие → чего редактор не даёт задать («поле» или «поле=значение») → почему */
type Untested = Record<string, Record<string, string>>;
type Target = { include: { uid: string }[] } | null;
const uidsOf = (target: Target | undefined) => target?.include.map((x) => x.uid).join() ?? "";
interface Step {
  type?: string;
  source?: string;
  action?: string;
  target?: Target;
  params?: Record<string, unknown>;
}
interface Rule {
  id: string;
  version: string;
  name: string;
  enabled: boolean;
  triggers: { event: string; target?: Target }[];
  steps: Step[];
}
/** На этом сервере действию не над чем работать. */
class Missing extends Error {}

async function actionsOf(api: Api): Promise<Action[]> {
  const kinds = (await api.kinds()) as (Omit<Kind, "actions"> & {
    actions?: { id: string; ruleAction?: boolean; params?: { properties?: Record<string, Schema> } }[];
  })[];
  const { ruleActions = [] } = (await api.reference()) as {
    ruleActions?: { source: string; action: string; fields: { id: string; schema?: Schema }[] }[];
  };
  return [
    ...kinds.flatMap((k) =>
      (k.actions ?? [])
        .filter((a) => a.ruleAction)
        .map((a) => ({
          name: `${k.kind} · ${a.id}`,
          option: `u:${a.id}`,
          kind: k.kind,
          id: a.id,
          fields: a.params?.properties ?? {},
        })),
    ),
    ...ruleActions.map((a) => ({
      name: `${a.source}.${a.action}`,
      option: `s:${a.source}.${a.action}`,
      id: a.action,
      fields: Object.fromEntries(a.fields.map((f) => [f.id, f.schema ?? {}])),
    })),
  ];
}
const optionsOf = (s: Schema): string[] => (s.enum ?? s.items?.enum ?? []).filter((x) => x !== null).map(String);

// ── Поля шага ──
/** Поле, как его видит человек: чем меняют, подпись, значение и варианты */
interface Control {
  /** Место среди полей шага: по нему поле меняют сразу после чтения */
  at: number;
  what: "select" | "text" | "number" | "date" | "toggle" | "radio";
  label: string;
  value: string;
  options: string[];
  /** У списка есть пустой пункт: «Камера события», «—» */
  empty: boolean;
  min: number | null;
  max: number | null;
}
const FIELD = "select, input, textarea, [role=switch]";
/** Поле страницы: типов DOM в сценариях нет (tsconfig.node.json) */
interface Field {
  tagName: string;
  value: string;
  checked: boolean;
  disabled: boolean;
  options: Iterable<{ value: string; text: string; disabled: boolean }>;
  labels: ArrayLike<{ textContent: string }> | null;
  ownerDocument: { getElementById: (id: string) => { textContent: string } | null };
  closest: (selector: string) => { textContent: string } | null;
  getAttribute: (name: string) => string | null;
  getClientRects: () => { length: number };
}
/** Всё, что можно изменить в шаге, по порядку */
const readControls = (step: Locator): Promise<Control[]> =>
  step.locator(FIELD).evaluateAll((all) =>
    (all as unknown as Field[]).flatMap((e, at) => {
      const doc = e.ownerDocument;
      const by = (attr: string) =>
        (e.getAttribute(attr) ?? "")
          .split(" ")
          .map((id) => (id ? (doc.getElementById(id)?.textContent ?? "") : ""))
          .join(" ")
          .trim();
      const around = (e.closest("label") ?? e.labels?.[0])?.textContent;
      const label = (e.getAttribute("aria-label") ?? "") || by("aria-labelledby") || (around ?? "").trim();
      const tag = e.tagName;
      const type = e.getAttribute("type") ?? "";
      // Поиск — не поле действия, закрытое окошко (inert) человеку недоступно
      if (e.disabled || type === "search" || e.closest("[inert]") || !e.getClientRects().length) return [];
      // Вид самого шага и список переменных у текста — не поля
      if (/^(Вид пункта|Вставить переменную)/.test(label)) return [];
      const toggle = e.getAttribute("role") === "switch" || type === "checkbox";
      const on = type === "checkbox" || type === "radio" ? e.checked : e.getAttribute("aria-checked") === "true";
      const what =
        tag === "SELECT"
          ? "select"
          : toggle
            ? "toggle"
            : type === "radio"
              ? "radio"
              : type === "number"
                ? "number"
                : type === "datetime-local"
                  ? "date"
                  : "text";
      const limit = (name: string) => (e.getAttribute(name) ? Number(e.getAttribute(name)) : null);
      return [
        {
          at,
          what,
          label: label.replace(/\s+/g, " "),
          value: toggle || what === "radio" ? String(on) : e.value,
          options:
            tag === "SELECT"
              ? [...e.options] // «Новое расписание…» — кнопка в списке, а не значение
                  .filter((o) => !o.disabled && o.value !== "" && !o.text.endsWith("…"))
                  .map((o) => o.value)
              : [],
          // «Выберите…» — не значение: поле обязательно
          empty:
            tag === "SELECT" &&
            [...e.options].some((o) => !o.disabled && o.value === "" && !o.text.trim().endsWith("…")),
          min: limit("min"),
          max: limit("max"),
        } satisfies Control,
      ];
    }),
  );
/** Чтения, ответ на которые страница ещё ждёт: роли, хранилища, раскладки приходят в список после формы */
const reading = new WeakMap<Page, Set<unknown>>();
function watch(page: Page) {
  const open = new Set<unknown>();
  reading.set(page, open);
  // Поток событий (/events) не кончается никогда
  page.on("request", (r) => {
    if (r.method() === "GET" && r.resourceType() !== "eventsource" && !/\/events\b/.test(r.url())) open.add(r);
  });
  page.on("requestfinished", (r) => open.delete(r));
  page.on("requestfailed", (r) => open.delete(r));
}
/** Форма дочитала своё: дважды подряд — ни одного чтения, между ними страница успела перерисоваться */
async function quiet(page: Page) {
  const open = reading.get(page);
  let still = 0;
  await expect
    .poll(
      async () => {
        await page.evaluate("new Promise((done) => requestAnimationFrame(() => setTimeout(done)))");
        still = open?.size ? 0 : still + 1;
        return still > 1 ? "" : [...(open ?? [])].map((r) => (r as { url: () => string }).url()).join(" ") || "ещё раз";
      },
      { message: "форма дочитала свои списки", intervals: [0], timeout: wait(20_000) },
    )
    .toBe("");
}
/** Поле узнаём по подписи и номеру среди таких же */
function keyed(list: Control[]): [string, Control][] {
  const seen = new Map<string, number>();
  return list.map((c) => {
    const name = `${c.what}|${c.label}`;
    const n = (seen.get(name) ?? 0) + 1;
    seen.set(name, n);
    return [n > 1 ? `${name}|${String(n)}` : name, c];
  });
}

/** Длинный список (роли, хранилища, правила) весь не перебираем: хватит двух значений */
const LONG = 12;
const wanted = (options: string[]) => (options.length > LONG ? options.slice(0, 2) : options);

/** Списки и выключатели, которые встретились: что у них выбирают и какими были остальные, когда поле показалось */
interface Seen {
  key: string;
  all: string[];
  beside: Map<string, string>;
}
class Filler {
  private readonly seen = new Map<string, Seen>();
  /** Поле → значения, которые уже сохраняли */
  private readonly tried = new Map<string, Set<string>>();
  /** Выбор этого круга: вернуть на экран поле, которое спрятал другой список («Режим охраны» есть только у «Поставить») */
  private forced = new Map<string, string>();
  /** Что ввели в этом круге: поле → значение */
  readonly entered = new Map<string, string>();
  /** Поля, которые человек менял. У необязательного списка без пустого пункта видно первое значение, хотя его никто не
   * выбирал и на сервер оно не ушло: такое поле с сервером не сверяем, пока его не тронули */
  readonly touched = new Set<string>();
  private count = 0;
  private readonly tag: string;
  constructor(tag: string) {
    this.tag = tag;
  }
  /** Один список с разными вариантами (у другой команды — другие) — разные поля */
  private id(key: string, c: Control) {
    return `${key}#${c.options.join()}`;
  }
  private open(id: string) {
    const tried = this.tried.get(id);
    return this.seen.get(id)?.all.filter((x) => !tried?.has(x)) ?? [];
  }
  private choices(c: Control): string[] {
    if (c.what === "select") return wanted(c.options);
    return c.what === "toggle" ? ["true", "false"] : [];
  }
  /** Запомнить списки, которые сейчас на экране */
  note(list: [string, Control][]) {
    const now = list.filter(([, c]) => c.what === "select" || c.what === "toggle");
    for (const [key, c] of now) {
      const id = this.id(key, c);
      if (this.seen.has(id)) continue;
      const beside = new Map(now.filter(([k]) => k !== key).map(([k, x]) => [k, x.value]));
      // Остальной выбор тот же, а варианты другие: список обновился (на сервере завели правило), это то же поле
      for (const [was, x] of [...this.seen])
        if (x.key === key && isDeepStrictEqual(x.beside, beside)) {
          this.tried.set(id, new Set([...(this.tried.get(id) ?? []), ...(this.tried.get(was) ?? [])]));
          this.seen.delete(was);
        }
      this.seen.set(id, { key, all: this.choices(c), beside });
    }
  }
  /** Новый круг. Всё, что на экране, уже выбирали, а спрятанное — нет: вернуть выбор, при котором оно было видно */
  start(list: [string, Control][]) {
    this.entered.clear();
    this.note(list);
    const shown = new Set(list.map(([key, c]) => this.id(key, c)));
    const left = [...this.seen.keys()].filter((id) => this.open(id).length);
    const hidden = left.some((id) => shown.has(id)) ? undefined : left[0];
    this.forced = (hidden !== undefined && this.seen.get(hidden)?.beside) || new Map<string, string>();
  }
  /** Остались ли значения, которых не сохраняли, — и у полей, которых сейчас на экране нет */
  left() {
    return [...this.seen.keys()].some((id) => this.open(id).length);
  }
  /** Кругов не больше, чем значений, с запасом на возврат к спрятанному */
  get rounds() {
    return 4 + 2 * [...this.seen.values()].reduce((n, x) => n + x.all.length, 0);
  }
  /** Значение дошло до сервера (или это выключатель, который туда шлёт только «да») */
  saved(key: string, c: Control) {
    const id = this.id(key, c);
    this.tried.set(id, (this.tried.get(id) ?? new Set()).add(c.value));
  }
  /** Что ввести в поле в этом круге; null — оставить как есть */
  next(key: string, c: Control): string | null {
    this.count += 1;
    const n = this.count;
    switch (c.what) {
      case "radio":
        return null;
      case "select":
      case "toggle": {
        const back = this.forced.get(key);
        if (back !== undefined && (this.choices(c).includes(back) || (back === "" && c.empty))) return back;
        const open = this.open(this.id(key, c));
        // Осталось только то, что уже на экране: уйти с него и вернуться в следующем круге
        return (
          open.find((x) => x !== c.value) ?? (open.length ? this.choices(c).find((x) => x !== c.value) : null) ?? null
        );
      }
      case "number": {
        const min = c.min ?? 1;
        const max = c.max ?? min + 1_000;
        // Своё у каждого поля и круга, но в пределах системы
        return String(min + ((n * 7 + 1) % (max - min + 1)));
      }
      case "date":
        // Поля «С» и «По» идут по порядку: каждое следующее время — позже
        return `2026-01-${String((n % 27) + 1).padStart(2, "0")}T10:${String(n % 60).padStart(2, "0")}`;
      case "text":
        return this.words(c.label, n);
    }
  }
  private words(label: string, n: number) {
    const own = `${this.tag}${String(n)}`;
    // Адреса — для примеров (RFC 2606, RFC 5737): на настоящем сервере по ним никого нет
    if (/адрес|url/i.test(label)) return `http://192.0.2.10/${own}`;
    if (/^кому/i.test(label)) return `${own}@example.com`;
    return `проба ${own}`;
  }
}

// ── Редактор ──
const main = (page: Page) => page.getByRole("main");
async function controlsOf(step: Locator) {
  await quiet(step.page());
  // «Ещё параметры» закрыты, пока в них пусто: человек их раскрывает
  for (const more of await step.locator("details:not([open]) > summary").all()) await more.click();
  return readControls(step);
}
const stepOf = (page: Page) => page.getByRole("group", { name: "Действие 1", exact: true });

const openRules = (page: Page) =>
  page.getByRole("navigation", { name: "Разделы", exact: true }).getByText("Автоматизация", { exact: true }).click();

const pickIn = (scope: Locator) => scope.getByRole("button", { name: /^(Выбрать|Устройство из события)/ });
/** Объект, который человек найдёт в окне: по имени, а у тёзок — ещё по родителю в пути */
interface Found extends Unit {
  under?: string;
}
/** Окно выбора объекта: поиск по имени, отметка, «Готово» */
async function pickUnit(page: Page, button: Locator, ...units: Found[]) {
  await button.first().click();
  const box = page.getByRole("dialog");
  for (const { name, under } of units) {
    await box.getByRole("textbox", { name: "Поиск областей и устройств" }).fill(name);
    const row = box.getByRole("checkbox").filter({ has: page.getByText(name, { exact: true }) });
    await (under ? row.filter({ hasText: under }) : row).click();
  }
  await box.getByRole("button", { name: "Готово" }).click();
  await expect(box).toHaveCount(0);
}

/** Заполнить шаг: по кругу все поля, и те, что появились из-за выбора */
async function fill(page: Page, filler: Filler, skip: (c: Control) => boolean) {
  const done = new Set<string>();
  // Новые поля и списки приносит только выбор: после текста и числа ждать нечего
  let read = controlsOf;
  for (;;) {
    const list = keyed(await read(stepOf(page))).filter(([, c]) => !skip(c));
    if (done.size) filler.note(list);
    else filler.start(list);
    const next = list.find(([key]) => !done.has(key));
    if (!next) return;
    const [key, c] = next;
    done.add(key);
    const value = filler.next(key, c);
    if (value === null || value === c.value) continue;
    filler.touched.add(key);
    filler.entered.set(key, value);
    const field = stepOf(page).locator(FIELD).nth(c.at);
    if (c.what === "select") await field.selectOption(value);
    else if (c.what === "toggle") await field.click();
    else await field.fill(value);
    read = c.what === "select" || c.what === "toggle" ? controlsOf : readControls;
  }
}
/** Поля держат введённое: форма не стёрла его и не поправила — ни сразу, ни после другого выбора. Поля может уже не
 * быть: его спрятал выбор */
const erased = (filler: Filler, shown: [string, Control][]) =>
  shown.flatMap(([key, c]) => {
    const was = filler.entered.get(key);
    return was === undefined || was === c.value ? [] : [`«${c.label}»: ввели «${was}», а поле показывает «${c.value}»`];
  });

/** «Показать план» → «Применить». Консоль правило не пускает — причина в тексте ошибки */
async function apply(page: Page, done: RegExp) {
  await page.getByRole("button", { name: /^Показать план/ }).click();
  const box = page.getByRole("dialog");
  const go = box.getByRole("button", { name: /^Применить/ });
  await expect(go).toBeVisible();
  // Широкое действие просит подтвердить: «Понимаю, что…»
  const sure = box.getByRole("checkbox");
  if (await sure.count()) await sure.check();
  if (await go.isDisabled()) throw new Error(`консоль не пускает правило: ${(await box.innerText()).slice(0, 500)}`);
  await go.click();
  const ok = page.getByText(done).first();
  const no = main(page).getByRole("alert").first();
  await expect(ok.or(no).first()).toBeVisible();
  if (!(await ok.isVisible())) throw new Error(`сервер не принял правило: ${await no.innerText()}`);
}

// ── Объекты действия ──
interface Event {
  id: string;
  rule?: boolean;
  ends?: boolean;
}
type KindFull = Omit<Kind, "events"> & { events?: Event[] };

/** Объекты вида — один раз на стенд: имена и команды сценарий не меняет */
const listed = new Map<string, Promise<Unit[]>>();
function unitsOf(api: Api, kind: string) {
  const key = `${api.url}|${kind}`;
  const list = listed.get(key) ?? api.units(`kind=${encodeURIComponent(kind)}&limit=1000`);
  listed.set(key, list);
  return list;
}
/** Объекты вида, которые человек найдёт в окне выбора: сначала те, на которых видно больше (команды, пресеты). Окно
 * показывает и объекты других видов (among): тёзку отличают по родителю, он назван в пути.
 * Объект со своими командами (operations, «единица» СКУД) — для действия «Команда…» (unit), для остальных — последним:
 * реле двери сервер в «Управлять реле» не принимает, и окно выбора не даёт его отметить (e2e/react/acs-relay-rule.spec.ts).
 * Для «Обхода» — сначала камеры с обходами */
async function targetsOf(api: Api, kind: string, among: string[], action = ""): Promise<Found[]> {
  const all = await unitsOf(api, kind);
  const near = (await Promise.all([...new Set([kind, ...among])].map((k) => unitsOf(api, k)))).flat();
  const size = (x: unknown) => (Array.isArray(x) ? x.length : 0);
  const rich = ({ properties: p }: Unit) =>
    (size(p["commands"]) * 10 + size(p["operations"])) * (action === "unit" ? 1 : -1) +
    size(p["presets"]) * 10 +
    (action === "ptz.tour" ? size(p["tours"]) * 100 : 0) +
    (p["ptz"] === true ? 5 : 0);
  const twins = (u: Unit) => near.filter((x) => x.uid !== u.uid && x.name === u.name);
  const parents = [...new Set(all.flatMap((u) => [u, ...twins(u)]).flatMap((u) => u.parentId ?? []))];
  const names = new Map<string, string>();
  if (all.some((u) => twins(u).length))
    for (let i = 0; i < parents.length; i += 100)
      for (const p of await api.units(`ids=${parents.slice(i, i + 100).join(",")}`)) names.set(p.uid, p.name);
  const nameOver = (u: Unit) => names.get(u.parentId ?? "") ?? "";
  return all
    .flatMap((u): Found[] => {
      const same = twins(u);
      if (!same.length) return [u];
      const under = nameOver(u);
      return under && !same.some((x) => nameOver(x).includes(under)) ? [{ ...u, under }] : [];
    })
    .sort((a, b) => rich(b) - rich(a));
}
interface Trigger {
  /** Код события и вид, у которого оно есть */
  event: string;
  unit: Found;
}
/** Сервер, на котором консоль заводит правило: первый в списке (ruleServersQuery). Правило работает в его домене. У
 * системы без видеосерверов (набор agents) такого сервера нет, и правило ни к какому домену не привязано */
async function homeOf(api: Api) {
  const servers = (await api.units("implements=vms.server/1&limit=1000")).filter(
    (s) => s.properties["allocated"] !== false,
  );
  return { home: servers[0], servers };
}
/** Событие правила: у него есть конец («пока идёт событие»), а объект — в домене цели действия */
async function triggerFor(api: Api, domainId: string | null | undefined): Promise<Trigger> {
  const kinds = (await api.kinds()) as KindFull[];
  const list = kinds
    .flatMap((k) => (k.events ?? []).filter((e) => e.rule !== false).map((e) => ({ kind: k, e })))
    .sort(
      (a, b) =>
        Number(b.e.ends ?? false) - Number(a.e.ends ?? false) ||
        Number(b.kind.implements?.includes("vms.camera/1") ?? false) -
          Number(a.kind.implements?.includes("vms.camera/1") ?? false),
    );
  for (const kind of new Set(list.map((x) => x.kind.kind))) {
    const event = list.find((x) => x.kind.kind === kind)?.e.id;
    const among = list.filter((x) => x.e.id === event).map((x) => x.kind.kind);
    const unit = (await targetsOf(api, kind, among)).find((u) => !domainId || u.domainId === domainId);
    if (unit && event) return { event, unit };
  }
  throw new Missing("нет объекта, событие которого запускает правило");
}

// ── Правило ──
/** Листья значения: что сохранено и под каким полем */
interface Leaf {
  field: string;
  value: string;
}
function leavesOf(field: string, v: unknown, inside = false): Leaf[] {
  if (v === null || v === undefined) return [];
  if (Array.isArray(v)) return v.flatMap((x) => leavesOf(field, x, inside));
  if (typeof v === "object")
    return Object.entries(v).flatMap(([k, x]) => leavesOf(inside ? field : `${field}.${k}`, x, true));
  return [{ field, value: typeof v === "string" ? v : JSON.stringify(v) }];
}
/** Всё, что шаг хранит, кроме того, чем действие названо. Параметр команды — с её именем: parameters.open.time */
function paramsOf(a: Action, step: Step): Leaf[] {
  const own = a.kind ? (step.params ?? {}) : step;
  const operation = step.params?.["operation"];
  return Object.entries(own)
    .filter(([k]) => a.kind || !["source", "action", "type"].includes(k))
    .flatMap(([k, v]) => leavesOf(k === "parameters" && typeof operation === "string" ? `${k}.${operation}` : k, v));
}
/** Параметры команд объекта (Unit.properties.commands): время открытия, режим охраны */
interface Param {
  field: string;
  label: string;
  options: string[];
}
function commandParams(target: Unit | undefined): Param[] {
  const commands = (target?.properties["commands"] ?? []) as {
    id: string;
    params?: { key: string; name?: string; options?: string[] | null }[];
  }[];
  return commands.flatMap((c) =>
    (c.params ?? []).map((p) => ({
      field: `parameters.${c.id}.${p.key}`,
      label: p.name ?? p.key,
      options: p.options ?? [],
    })),
  );
}
/** Подпись на экране → поля, которые она называет. Подписи — из словаря и описания системы, а не с самой формы: иначе
 * два поля, которые консоль перепутала, сошлись бы */
function fieldsBy(a: Action, target: Unit | undefined): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const add = (label: string | undefined, field: string) => {
    if (label) out.set(label, [...new Set([...(out.get(label) ?? []), field])]);
  };
  for (const [field, schema] of Object.entries(a.fields)) {
    // Форма известного шага берёт свою подпись, форма по описанию — подпись системы, затем общую (StepParams, ParamGrid)
    const own = RU[`rules.param.${a.kind ? a.id : a.name}.${field}`];
    const system = schema["x-label"]?.text;
    add(own, field);
    add(system, field);
    if (!own || !system) add(RU[`rules.param.${field}`] ?? field, field);
  }
  if (a.id === "disable") add(FOR_GOOD, "minutes");
  if ("scheduleId" in a.fields) add(RU["rules.cond.time"], "scheduleId");
  for (const p of commandParams(target)) add(p.label, p.field);
  return out;
}
/** Подпись без хвоста: «Скорость (необязательно), от 1 до 100» → «Скорость» */
const bare = (label: string) =>
  label
    .replace(/, (от \S+ до \S+|не больше \S+)$/, "")
    .replace(/ \(необязательно\)$/, "")
    .replace(/ \*$/, "");

/** Реле: один список «импульс, включить, выключить» пишет поле state */
const RELAY = "pulse,on,off";
/** «Без срока»: минут на сервере нет, своего поля у галочки тоже */
const FOR_GOOD = RU["rules.disable.forGood"];
/** Как значение с экрана лежит на сервере */
function savedAs(c: Control): string | null {
  if (c.what === "radio" || c.label === FOR_GOOD) return null;
  if (c.what === "toggle") return c.value === "true" ? "true" : null;
  if (c.what === "select" && c.options.join() === RELAY) return String(c.value !== "off");
  return c.value === "" ? null : c.value;
}
/** Экран против сервера, поле с полем: что из показанного сохранено, чего не хватает и что лишнее */
function compare(shown: [string, Control][], saved: Leaf[], by: Map<string, string[]>) {
  const extra = [...saved];
  const kept: [string, Control][] = [];
  const lost: [string, Control, string][] = [];
  const unknown: Control[] = [];
  for (const [key, c] of shown) {
    const fields = by.get(bare(c.label));
    if (!fields) unknown.push(c);
    const own = (l: Leaf) => !fields || fields.includes(l.field);
    const want = savedAs(c);
    // Выключенное хранят как false или не хранят совсем
    const i = extra.findIndex((l) => own(l) && l.value === (c.what === "toggle" ? (want ?? "false") : want));
    if (i >= 0) extra.splice(i, 1);
    if (want === null || i >= 0) kept.push([key, c]);
    else lost.push([key, c, fields?.join(" или ") ?? "?"]);
  }
  return { kept, lost, extra, unknown };
}

const ADD_END = "Добавить событие конца";
const END_OBJECT = /^Объект, чьё событие кончает (запись|звук)$/;
/** У звука событие камеры без камеры — ошибка шага: он ждал бы событие самого динамика и не кончился */
const SOUND_OBJECT = "Объект, чьё событие кончает звук";
/** Список, который добавляет строку, а не хранит значение */
const isAdder = (c: Control) => c.label.startsWith(ADD_END);
/** События конца заполняет endEvent, а не общий круг */
const isEnd = (c: Control) => isAdder(c) || /^Событие конца \d/.test(c.label);

/** Событие конца: на круг — одно, через круг — со своим объектом, у звука — всегда с ним. Список есть не при каждом «до какого момента» */
async function endEvent(page: Page, trigger: Trigger, round: number): Promise<Leaf[]> {
  const step = stepOf(page);
  const add = step.getByRole("combobox", { name: ADD_END });
  if (!(await add.count())) return [];
  const remove = step.getByRole("button", { name: /^Убрать событие конца/ });
  while (await remove.count()) await remove.first().click();
  await add.selectOption(trigger.event);
  // Под курсором подпись кнопки уходит во всплывающую подсказку, и по ней кнопку не найти
  await page.mouse.move(0, 0);
  await expect(step.getByTitle(END_OBJECT)).toBeVisible();
  const event = { field: "endEvents.event", value: trigger.event };
  if (round % 2 === 0 && !(await step.getByTitle(SOUND_OBJECT).count())) return [event];
  await pickUnit(page, step.getByTitle(END_OBJECT), trigger.unit);
  return [event, { field: "endEvents.deviceId", value: trigger.unit.uid }];
}

// ── Формы шага ──
/** Чем заполняют шаг: общая форма или своя у действия */
interface Form {
  fill: (round: number) => Promise<void>;
  /** Чего форма не удержала */
  erased: (shown: [string, Control][]) => string[];
  /** Что на экране и на сервере не сошлось */
  wrong: (shown: [string, Control][], step: Step) => string[];
  /** Нужен ли ещё круг */
  more: () => boolean;
  /** Больше кругов быть не может */
  rounds: () => number;
}
function anyForm(page: Page, a: Action, trigger: Trigger, target: Unit | undefined, tag: string): Form {
  const by = fieldsBy(a, target);
  const filler = new Filler(tag);
  /** Событие конца, которое добавил последний круг */
  let end: Leaf[] = [];
  const words = (list: Leaf[]) => list.map((l) => `${l.field} = ${l.value}`).join(", ") || "нет";
  return {
    fill: async (round) => {
      await fill(page, filler, isEnd);
      end = await endEvent(page, trigger, round);
    },
    erased: (shown) => erased(filler, shown),
    wrong: (shown, step) => {
      const saved = paramsOf(a, step);
      const now = saved.filter((l) => l.field.startsWith("endEvents."));
      const { kept, lost, extra, unknown } = compare(
        shown.filter(([, c]) => !isEnd(c)),
        saved.filter((l) => !now.includes(l)),
        by,
      );
      for (const [key, c] of kept) filler.saved(key, c);
      return [
        ...lost
          .filter(([key]) => filler.touched.has(key))
          .map(([, c, field]) => `«${c.label}» (${field}): ввели «${c.value}», на сервере этого нет`),
        ...extra.map((l) => `на сервере ${l.field} = «${l.value}», а на экране этого нет`),
        // На чужом сервере подписи и словарь могут разойтись, на demo — нет
        ...(strict ? unknown.map((c) => `«${c.label}»: ни одно поле действия так не называется`) : []),
        ...(isDeepStrictEqual(now, end) ? [] : [`событие конца на сервере: ${words(now)}; выбрали: ${words(end)}`]),
      ];
    },
    more: () => filler.left(),
    rounds: () => filler.rounds,
  };
}
/** «Забрать записи из другого хранилища»: своя форма (ReplicateFrom.tsx). Круги: все камеры за период; выбранные камеры,
 * самые старые из удержанных; удержанные за период */
async function replicaForm(page: Page, api: Api, target: Unit): Promise<Form> {
  const step = stepOf(page);
  const source = step.getByLabel("Откуда забрать *");
  await step.getByLabel("Куда копировать *").selectOption(target.uid);
  // Источник: в домене цели и с камерами
  let from: { uid: string; cameras: Unit[] } | undefined;
  await expect(source.locator("option").nth(1)).toBeAttached();
  const listed = await source
    .locator("option")
    .evaluateAll((all) => (all as unknown as { value: string }[]).map((o) => o.value));
  for (const uid of listed) {
    if (!uid || (await api.unit(uid)).domainId !== target.domainId) continue;
    const cameras = await api.units(`archiveId=${uid}&implements=vms.camera/1&limit=100`);
    if (cameras.length > (from?.cameras.length ?? 0)) from = { uid, cameras };
  }
  if (!from) throw new Missing("нет хранилища-источника, в которое пишут камеры");
  const { uid, cameras } = from;
  let want: Record<string, unknown> = {};
  // Время вводят по часам системы (Me.timezone), сервер хранит его в UTC
  const { timezone: timeZone } = await api.get<{ timezone: string }>("/me");
  const onClock = (v: unknown) =>
    typeof v === "string" ? new Date(v).toLocaleString("sv-SE", { timeZone }).replace(" ", "T").slice(0, 16) : v;
  const period = async (day: number) => {
    const out: Record<string, string> = {};
    for (const [key, label, at] of [
      ["from", "С", `2026-01-0${String(day)}T10:15`],
      ["to", "По", `2026-01-0${String(day + 1)}T11:25`],
    ] as const) {
      await step.getByLabel(label, { exact: true }).fill(at);
      out[key] = at;
    }
    return out;
  };
  return {
    fill: async (round) => {
      if (round === 0) {
        await source.selectOption(uid);
        want = { sourceId: uid, ...(await period(1)) };
      } else if (round === 1) {
        await step.getByRole("radio", { name: "Только выбранные" }).click();
        const picked = cameras.slice(0, 2);
        for (const c of picked)
          await step.locator(".hc-cams").getByRole("checkbox", { name: c.name, exact: true }).first().check();
        await step.getByRole("switch", { name: "Только удержанные записи" }).click();
        await step.getByRole("radio", { name: "Самые старые записи" }).click();
        await step.getByLabel("Глубина проверки, мин").fill("37");
        want = { sourceId: uid, cameraIds: picked.map((c) => c.uid), heldOnly: true, depthSec: 37 * 60 };
      } else {
        await step.getByRole("radio", { name: "Период" }).click();
        want = { ...want, ...(await period(3)) };
        delete want["depthSec"];
      }
    },
    erased: () => [],
    wrong: (_, { params = {} }) => {
      const saved = Object.fromEntries(
        Object.entries(params)
          .filter(([, v]) => v !== false)
          .map(([k, v]) => [k, k === "from" || k === "to" ? onClock(v) : v]),
      );
      return isDeepStrictEqual(saved, want)
        ? []
        : [`на сервере ${JSON.stringify(params)}, а ввели ${JSON.stringify(want)}`];
    },
    more: () => Object.keys(want).length !== 5,
    rounds: () => 3,
  };
}

/** Правило с нуля: событие, действие, цель. Возвращает уже названное, но не сохранённое правило */
async function create(page: Page, a: Action, name: string, trigger: Trigger, targets: Found[]) {
  await openRules(page);
  await page.getByRole("button", { name: "Правило", exact: true }).click();
  await page.getByRole("radio", { name: /По событию/ }).click();
  await page.getByRole("button", { name: "Далее" }).click();
  await page.getByRole("button", { name: "Создать правило" }).click();
  await page.getByRole("textbox", { name: "Название", exact: true }).fill(name);
  if (foreign) await page.getByRole("radio", { name: "Выключено" }).click();
  await page.getByLabel("Добавить событие", { exact: true }).selectOption(trigger.event);
  await pickUnit(page, pickIn(page.getByRole("region", { name: "Если", exact: true })), trigger.unit);
  await page.getByLabel("Добавить действие", { exact: true }).selectOption(a.option);
  await expect(stepOf(page)).toBeVisible();
  if (targets.length && a.id !== "replicateFrom") await pickUnit(page, pickIn(stepOf(page)), ...targets);
}

/** Серверы, в папке UserScripts которых есть файлы: у других «Запустить скрипт» выбирать не из чего */
async function withScripts(api: Api, servers: Found[]): Promise<Found[]> {
  const listed = await Promise.all(
    servers.map(async (s) => {
      // Сервер без связи своих файлов не называет
      if (s.status?.link === "offline") return [];
      const { result } = await api.send<{ result: { items: unknown[] } }>(
        "POST",
        `/units/${encodeURIComponent(s.uid)}/actions/scripts.list`,
        { idempotencyKey: crypto.randomUUID(), params: {} },
      );
      return result.items;
    }),
  );
  return servers.filter((_, i) => listed[i]?.length);
}
/** Собрать правило с действием и сохранить его столько раз, сколько у действия значений. */
async function lifeOf(a: Action, page: Page, api: Api, url: string): Promise<string[]> {
  const { home, servers } = await homeOf(api);
  const among = ((await api.kinds()) as KindFull[]).filter((k) => k.actions?.some((x) => x.id === a.id));
  const found = a.kind
    ? await targetsOf(
        api,
        a.kind,
        among.map((k) => k.kind),
        a.id,
      )
    : [];
  const targets = a.name === "server · script" ? await withScripts(api, found) : found;
  const target = targets.find((u) => u.domainId === home?.domainId) ?? targets[0];
  if (a.kind && !target)
    throw new Missing(
      (await unitsOf(api, a.kind)).length
        ? `объекты вида ${a.kind} в окне выбора не различить: имена и родители одинаковы`
        : `нет объекта вида ${a.kind}`,
    );
  // Из одной камеры случайную не выбирают: поле видно, когда камер несколько
  const second = "randomCamera" in a.fields && targets.find((u) => u !== target && u.domainId === target?.domainId);
  const chosen = [...(target ? [target] : []), ...(second ? [second] : [])];
  const domainId = target ? target.domainId : home?.domainId;
  const trigger = await triggerFor(api, domainId);
  const name = api.mark("Действие");
  const find = async () => (await api.all<Rule>("/rules")).find((r) => r.name === name);
  api.undo(`удалить правило «${name}»`, async () => {
    const rule = await find();
    if (rule) await api.deleteObjects([{ id: rule.id, version: rule.version }]);
  });
  watch(page);
  await openConsole(page, url, "", true);
  await create(page, a, name, trigger, chosen);
  if (home && domainId !== home.domainId) {
    // Объект — в другом домене: правило переходит в него само
    if (!servers.some((x) => x.domainId === domainId)) throw new Missing("в домене объекта нет сервера для правила");
    await page.getByRole("tab", { name: "Общие" }).click();
    await expect(main(page).getByRole("combobox", { name: "Домен", exact: true })).toHaveValue(domainId ?? "");
    await page.getByRole("tab", { name: "Настройка" }).click();
  }

  const form =
    target && a.id === "replicateFrom"
      ? await replicaForm(page, api, target)
      : anyForm(page, a, trigger, target, api.tag);
  const saved: Leaf[] = [];
  for (let round = 0; ; round++) {
    await form.fill(round);
    const shown = keyed(await controlsOf(stepOf(page))).filter(([, c]) => !isAdder(c));
    const gone = form.erased(shown);
    if (gone.length) throw new Error(gone.join("; "));
    await apply(page, round ? /^Правило применено/ : /^Правило создано/);
    const rule = await find();
    if (!rule) throw new Error("правила с этим именем на сервере нет");
    if (rule.enabled === foreign) throw new Error(`правило ${rule.enabled ? "включено" : "выключено"}`);
    const [step] = rule.steps;
    if (rule.steps.length !== 1 || !step) throw new Error(`шагов на сервере ${String(rule.steps.length)}, а не один`);
    const id = step.source ? `${step.source}.${step.action ?? ""}` : step.action;
    if (id !== (a.kind ? a.id : a.name)) throw new Error(`на сервере действие «${id ?? ""}»`);
    const to = uidsOf(step.target);
    const want = chosen.map((u) => u.uid).join();
    if (to !== want) throw new Error(`цель на сервере — ${to || "никто"}, а выбрали ${want}`);
    const [on] = rule.triggers;
    if (rule.triggers.length !== 1 || on?.event !== trigger.event || uidsOf(on.target) !== trigger.unit.uid)
      throw new Error(`событие на сервере: ${JSON.stringify(rule.triggers)}`);
    const wrong = form.wrong(shown, step);
    if (wrong.length) throw new Error(wrong.join("; "));
    saved.push(...paramsOf(a, step));
    // Читает правило с сервера, а не из вкладки: правка сохранена, черновика нет
    await page.reload();
    await openRules(page);
    await page.getByRole("treeitem", { name: new RegExp(`${name}$`) }).click();
    const read = async () =>
      Object.fromEntries(
        keyed(await controlsOf(stepOf(page)))
          .filter(([, c]) => !isAdder(c))
          .map(([key, c]) => [key, c.value]),
      );
    await expect
      .poll(read, { message: "после перезагрузки редактор показывает то, что сохранил", timeout: wait(20_000) })
      .toEqual(Object.fromEntries(shown.map(([key, c]) => [key, c.value])));
    // Объекты — на кнопках, а не в полях: цель действия, источник события, объект события конца
    const named = (scope: Locator, unit: Unit, what: string) =>
      expect(
        scope.getByRole("button", { name: unit.name }).first(),
        `после перезагрузки на кнопке — ${what} «${unit.name}»`,
      ).toBeVisible();
    await named(page.getByRole("region", { name: "Если", exact: true }), trigger.unit, "источник события");
    if (target && !second && a.id !== "replicateFrom") await named(stepOf(page), target, "цель действия");
    if (paramsOf(a, step).some((l) => l.field === "endEvents.deviceId"))
      await expect(
        stepOf(page).getByTitle(END_OBJECT),
        "после перезагрузки на кнопке — объект события конца",
      ).toContainText(trigger.unit.name);
    if (!form.more()) return leftOf(a, saved, target);
    if (round > form.rounds()) throw new Error(`кругов больше ${String(round)}: значения списков не кончаются`);
  }
}

/** Чего редактор ни разу не сохранил: «поле» или «поле=значение». Команды и их параметры называет сам объект */
function leftOf(a: Action, saved: Leaf[], target: Unit | undefined): string[] {
  const has = (field: string) => saved.some((l) => l.field === field || l.field.startsWith(`${field}.`));
  const params = commandParams(target);
  const operations = (target?.properties["operations"] ?? []) as string[];
  const declared = Object.entries(a.fields).flatMap(([field, schema]) => {
    if (field === "parameters" && params.length) return params;
    return [{ field, options: field === "operation" ? operations : optionsOf(schema) }];
  });
  return declared.flatMap(({ field, options }) => {
    if (!has(field)) return [field];
    if (options.length > LONG) return [];
    return options.filter((o) => !saved.some((l) => l.field === field && l.value === o)).map((o) => `${field}=${o}`);
  });
}

const readUntested = () => JSON.parse(readFileSync(UNTESTED, "utf8")) as Untested;

test.describe("действия правил", () => {
  test.skip(!RUN && !ONLY, "ночной сценарий: GOALS_FIELDS=1 (test-map.yml)");
  if (RUN === "write" && PARTS > 1) throw new Error("GOALS_FIELDS=write — с GOALS_PARTS=1");

  for (let part = 0; part < PARTS; part++)
    test(`каждое действие правила, часть ${String(part + 1)}`, async ({ stand, api, context, page: first }, info) => {
      // Вкладки сценарий открывает сам, а показать правило списком (look, stand.ts) их контексту велит page
      await first.goto("about:blank");
      await api.need("createRule", "putRule", "deleteObjects");
      const all = await actionsOf(api);
      const mine = all.filter((a, i) => i % PARTS === part && (!ONLY || ONLY.includes(a.name) || ONLY.includes(a.id)));
      test.setTimeout(wait(30_000 + mine.length * 60_000));
      const baseline = readUntested();
      const untested: Untested = {};
      const failed: string[] = [];
      for (const x of (part === 0 && ONLY) || [])
        if (!all.some((a) => a.name === x || a.id === x)) failed.push(`GOALS_ACTION: действия «${x}» на сервере нет`);
      const say = (type: string, text: string) => {
        info.annotations.push({ type, description: text });
        console.log(`${type}: ${text}`);
      };
      for (const a of mine)
        await test.step(a.name, async () => {
          const known = KNOWN[a.name];
          const was = baseline[a.name];
          const page = await context.newPage();
          const own = new Api(stand.url, info);
          // Время теста вышло — finally не дождётся ответа, а уборка api идёт после теста и успеет
          api.undo(`убрать за «${a.name}»`, () => own.cleanup());
          try {
            const left = await lifeOf(a, page, own, stand.url);
            if (known) failed.push(`${a.name}: в KNOWN, а прошло — ошибку исправили, снимите строку`);
            if (strict && a.name in EMPTY) failed.push(`${a.name}: в EMPTY, а прошло — снимите строку`);
            if (left.length) untested[a.name] = Object.fromEntries(left.map((x) => [x, was?.[x] ?? ""]));
            if (!strict) {
              // Известное на demo не повторяем
              const fresh = left.filter((x) => !was?.[x]);
              if (fresh.length) say("заметка", `${a.name}: редактор не даёт задать ${fresh.join(", ")}`);
            } else if (RUN !== "write") {
              for (const x of left.filter((y) => !was?.[y]))
                failed.push(`${a.name}: редактор не даёт задать ${x}; в rule-actions-untested.json его нет`);
              for (const x of Object.keys(was ?? {}).filter((y) => !left.includes(y)))
                failed.push(`${a.name}: редактор сохраняет ${x} — снимите его из rule-actions-untested.json`);
            }
          } catch (e) {
            const text = (e instanceof Error ? e.message : String(e)).replace(/\u001b\[[0-9;]*m/g, "");
            if (DEBUG) await debug(page, a, text);
            if (e instanceof Missing && (!strict || text === EMPTY[a.name])) say("пропуск", `${a.name}: ${text}`);
            else if (known && text.startsWith(known.fails)) say("известная ошибка", `${a.name}: ${known.why}`);
            else failed.push(`${a.name}: ${text.replace(/\s+/g, " ").slice(0, ONLY ? 3_000 : 600)}`);
          } finally {
            await page.close();
            await own.cleanup().catch((e: unknown) => {
              failed.push(`${a.name}: ${e instanceof Error ? e.message : String(e)}`);
            });
          }
        });
      if (strict && !ONLY)
        for (const name of Object.keys({ ...baseline, ...KNOWN, ...EMPTY }))
          if (part === 0 && !all.some((a) => a.name === name))
            failed.push(`${name}: такого действия на сервере больше нет — снимите строку`);
      if (RUN === "write" && !failed.length)
        writeFileSync(UNTESTED, `${JSON.stringify(ONLY ? { ...baseline, ...untested } : untested, null, 2)}\n`);
      if (failed.length) console.log(failed.join("\n"));
      expect(failed, "действия правил: ошибки").toEqual([]);
    });
});

async function debug(page: Page, a: Action, text: string) {
  const tree = await page
    .getByRole("dialog")
    .or(main(page))
    .last()
    .ariaSnapshot()
    .catch(() => "");
  await page.screenshot({ path: `${DEBUG}/${a.name.replace(/\W/g, "_")}.png` }).catch(() => undefined);
  writeFileSync(`${DEBUG}/${a.name.replace(/\W/g, "_")}.txt`, `${text}\n\n${tree}`);
}
