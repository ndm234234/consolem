import { readFileSync } from "node:fs";
import path from "node:path";
import type { Locator, Page } from "@playwright/test";
import { type Api, expect, type Kind, strict, type Unit, wait } from "./goal.ts";
import { diff, filled, isTree, type Schema, type Tree } from "./options-state.ts";

// Поля карточки объекта (Ц-6, часть 3) — для сценариев detector-fields.spec.ts и camera-params.spec.ts. Сценарий читает
// с экрана всё, что можно изменить, и по своей таблице «подпись → поле контракта» знает, куда это должно попасть.
// Круги: в первом все переключатели включены (видны зависимые поля), во втором выключены, дальше снова включены;
// в каждом круге у каждого поля новое значение. Кругов три; больше — когда столько нужно, чтобы различить варианты. Круг уходит одним планом, потом сверяется весь объект: видно и нужное
// поле, и чужое. После перезагрузки карточка показывает введённое.

export type What = "select" | "text" | "number" | "range" | "switch" | "press" | "radio" | "checks";
interface Option {
  text: string;
  value: string;
  at: number;
  on: boolean;
  off: boolean;
}
/** Поле, как его видит человек. Кнопки одной группы, радио и галочки раздела — одно поле с вариантами */
export interface Shown {
  what: What;
  /** Место среди элементов карточки: по нему поле меняют сразу после чтения */
  at: number;
  section: string;
  group: string;
  label: string;
  value: string;
  options: Option[];
  min: number | null;
  max: number | null;
  /** 0 — любое число */
  step: number;
  off: boolean;
}

/** Что таблица знает о поле */
export interface Row {
  label: string | RegExp;
  /** Раздел или группа поля, когда подпись встречается не один раз */
  in?: string | RegExp;
  what?: What;
  /** Только у этих видов; у остальных подпись ищут в других строках */
  only?: string[];
  /** Поле контракта: «objectSize.min.0» */
  at: string;
  /** Вариант на экране → значение контракта */
  codes?: Record<string, unknown>;
  /** Вариантов в таблице нет, их называет система: объект — именем, файл сервера — своим именем, устройство сервера —
   * именем из computeDevices, label — подписью из контракта (x-enum-labels), value — подпись и есть значение */
  names?: "unit" | "file" | "device" | "label" | "value";
  /** Вариантов больше, чем в таблице: почему хватает этих */
  some?: string;
  /** Полей с этим значением на карточке два: почему. Показывать они должны одно и то же */
  twice?: string;
  /** Предел на экране не тот, что в контракте: почему */
  limits?: string;
  /** Несколько вариантов сразу: значение — список */
  many?: boolean;
  /** Число на экране во столько раз больше сохранённого */
  per?: number;
  /** Что ввести или выбрать в каждом круге; нет — сценарий решает сам */
  enter?: [string | null, string | null, string | null];
  /** Введённый текст → значение контракта */
  as?: (entered: string) => unknown;
  /** Переключатель, который заводит и убирает составное поле целиком: включён — вот это значение, выключен — поля нет */
  object?: Tree;
  /** Выключили — эти поля карточка снимает */
  clears?: string[];
  /** Варианты, которые сценарий не выбирает: почему */
  without?: Record<string, string>;
  /** Сценарий это поле не меняет: почему */
  skip?: string;
}

const FIELD = "select, input, textarea, [role=switch], button[aria-pressed]";
/** Элемент страницы: типов DOM в сценариях нет (tsconfig.node.json) */
interface El {
  tagName: string;
  type: string;
  value: string;
  checked: boolean;
  disabled: boolean;
  readOnly: boolean;
  min: string;
  max: string;
  step: string;
  textContent: string;
  options: Iterable<{ value: string; text: string; disabled: boolean }>;
  labels: ArrayLike<El> | null;
  childNodes: Iterable<{ nodeType: number; textContent: string; contains: (x: El) => boolean }>;
  ownerDocument: { getElementById: (id: string) => El | null };
  closest: (selector: string) => El | null;
  querySelector: (selector: string) => El | null;
  getAttribute: (name: string) => string | null;
  checkVisibility: () => boolean;
}
interface Raw extends Omit<Shown, "options"> {
  text: string;
  on: boolean;
  options: Option[];
}

/** Всё, что можно изменить в разделах карточки, по порядку */
export async function readFields(scope: Locator): Promise<Shown[]> {
  const raw: Raw[] = await scope.locator(FIELD).evaluateAll((all) =>
    (all as unknown as El[]).flatMap((e, at): Raw[] => {
      if (!e.checkVisibility()) return [];
      const doc = e.ownerDocument;
      const clean = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
      const nameOf = (x: El | null): string =>
        clean(x?.getAttribute("aria-label")) ||
        (x?.getAttribute("aria-labelledby") ?? "")
          .split(" ")
          .filter(Boolean)
          .map((id) => clean(doc.getElementById(id)?.textContent))
          .join(" ");
      // Заголовок без счётчиков и кнопок рядом с ним: только его собственный текст
      const own = (x: El | null) =>
        clean(
          [...(x?.childNodes ?? [])]
            .filter((n) => n.nodeType === 3)
            .map((n) => n.textContent)
            .join(" "),
        );
      const box = e.closest("section, details");
      const head = box?.querySelector(box.tagName === "DETAILS" ? "summary" : "h4, h3") ?? null;
      // Вне разделов — шапка карточки и кадр
      const section = box ? nameOf(box) || own(head) || clean(head?.textContent) || "без заголовка" : "";
      const group = nameOf(e.closest("[role=group], [role=radiogroup]"));
      const role = e.getAttribute("role");
      const what =
        e.tagName === "SELECT"
          ? "select"
          : role === "switch"
            ? "switch"
            : e.tagName === "BUTTON"
              ? "press"
              : e.type === "number" || e.type === "range" || e.type === "radio"
                ? e.type
                : e.type === "checkbox"
                  ? "checks"
                  : "text";
      const label = e.labels?.[0] ?? null;
      // Поле внутри своей подписи: варианты списка — не подпись
      const around = [...(label?.childNodes ?? [])].filter((n) => !n.contains(e)).map((n) => n.textContent);
      const text = what === "press" ? clean(e.textContent) : own(label) || clean(around.join(" "));
      const options =
        what === "select"
          ? [...e.options].map((o) => ({
              text: clean(o.text),
              value: o.value,
              at,
              on: o.value === e.value,
              off: o.disabled,
            }))
          : [];
      return [
        {
          what,
          at,
          section,
          group,
          // Отметка «изменено» входит в подпись поля, а в имя переключателя — нет
          label: what === "switch" ? nameOf(e) || text : (nameOf(e) || text).replace(/\s?изменено$/, ""),
          text,
          value:
            what === "switch"
              ? e.getAttribute("aria-checked") === "true"
                ? "on"
                : "off"
              : what === "select"
                ? (options.find((o) => o.on)?.text ?? "")
                : e.value,
          on: what === "press" ? e.getAttribute("aria-pressed") === "true" : e.checked,
          options,
          min: e.min ? Number(e.min) : null,
          max: e.max ? Number(e.max) : null,
          step: e.step === "any" ? 0 : Number(e.step || 1),
          off: e.disabled || e.readOnly || e.getAttribute("aria-disabled") === "true",
        },
      ];
    }),
  );
  const out: Shown[] = [];
  for (const { text, on, ...f } of raw) {
    if (f.what !== "press" && f.what !== "radio" && f.what !== "checks") {
      out.push(f);
      continue;
    }
    const label = f.group || f.section;
    let field = out.find((x) => x.what === f.what && x.section === f.section && x.label === label);
    if (!field) {
      field = { ...f, label, value: "", options: [], off: true };
      out.push(field);
    }
    field.options.push({ text, value: text, at: f.at, on, off: f.off });
    field.off &&= f.off;
    field.value = field.options
      .filter((o) => o.on)
      .map((o) => o.text)
      // Выбранные варианты карточка ставит первыми: порядок ничего не значит
      .toSorted()
      .join(", ");
  }
  return out;
}

const is = (rule: string | RegExp, text: string) => (typeof rule === "string" ? rule === text : rule.test(text));
export const rowOf = (table: Row[], kind: string, f: Shown) =>
  table.find(
    (r) =>
      is(r.label, f.label) &&
      (r.in === undefined || is(r.in, f.section) || (f.group !== "" && is(r.in, f.group))) &&
      (!r.what || r.what === f.what) &&
      (!r.only || r.only.includes(kind)),
  );
const nameOf = (f: Shown) => (f.label === f.section ? f.label : `${f.section || "вне разделов"} · ${f.label}`);

/** Значение по пути; число в пути — место в списке */
export function place(tree: Tree, at: string, value: unknown): Tree {
  const set = (x: unknown, [key = "", ...rest]: string[]): unknown => {
    const inner = (now: unknown) => (rest.length ? set(now, rest) : value);
    if (!/^\d+$/.test(key)) {
      const now = isTree(x) ? x : {};
      return { ...now, [key]: inner(now[key]) };
    }
    const list = Array.isArray(x) ? [...(x as unknown[])] : [];
    list[Number(key)] = inner(list[Number(key)]);
    return list;
  };
  return set(tree, at.split(".")) as Tree;
}
export const take = (tree: unknown, at: string) =>
  at.split(".").reduce<unknown>((x, key) => (x as Record<string, unknown> | null | undefined)?.[key], tree);
/** Дроби — без хвостов: 12,3 % и 0,123 — одно и то же */
const even = (x: unknown): unknown =>
  typeof x === "number"
    ? Math.round(x * 1e6) / 1e6
    : Array.isArray(x)
      ? x.map(even)
      : isTree(x)
        ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, even(v)]))
        : x;

/** Поле, которое на карточке стёрли, консоль снимает (null в Merge Patch), и сервер его не хранит: null — «поля нет» */
const withoutNulls = (x: Tree): Tree =>
  Object.fromEntries(
    Object.entries(x)
      .filter(([, v]) => v !== null)
      .map(([k, v]) => [k, isTree(v) ? withoutNulls(v) : v]),
  );
const withDefaults = (value: Tree, schema: Schema) => filled(withoutNulls(value), schema);

/** Объект на сервере одним деревом: имя и свойства, умолчания контракта — на своих местах */
export const treeOf = (u: Unit, schema: Schema) =>
  even({ ...withDefaults(u.properties, schema), name: u.name }) as Tree;
/** Схема этого объекта: у вида со schemaPerUnit — своя */
export async function unitSchema(api: Api, u: Unit): Promise<Schema> {
  const kind = (await api.kinds()).find((k) => k.kind === u.kind) as (Kind & { schemaPerUnit?: boolean }) | undefined;
  return kind?.schemaPerUnit
    ? api.get<Schema>(`/units/${encodeURIComponent(u.uid)}/schema`)
    : ((kind?.schema ?? {}) as Schema);
}
/** Описание поля по пути: «objectSize.min.0» */
const schemaAt = (schema: Schema | undefined, at: string) =>
  at.split(".").reduce<Schema | undefined>((s, key) => (/^\d+$/.test(key) ? s?.items : s?.properties?.[key]), schema);
/** Поля, которые человек вправе менять: «neuralNet.file» */
export function writable(schema: Schema, at = ""): string[] {
  return Object.entries(schema.properties ?? {}).flatMap(([key, s]) => {
    const x = s as Schema & { readOnly?: boolean; "x-hidden"?: boolean; "x-immutable"?: boolean };
    if (x.readOnly || x["x-hidden"] || x["x-immutable"]) return [];
    const here = at ? `${at}.${key}` : key;
    // Список составных частей: поля одной части («ppeNets.classification.0.file»)
    if (s.items?.properties) return writable(s.items, `${here}.0`);
    return s.properties ? writable(s, here) : [here];
  });
}

/** Правка, которая вернёт прежнее значение: составное поле — целиком, лишние части — null (Merge Patch) */
const again = (was: unknown, now: unknown): unknown =>
  isTree(was) && isTree(now)
    ? Object.fromEntries(
        [...new Set([...Object.keys(now), ...Object.keys(was)])].map((k) => [k, again(was[k], now[k])]),
      )
    : (was ?? null);
/** Вернуть после цели имя и все свойства объекта, которые она изменила */
export async function keepUnit(api: Api, uid: string) {
  const was = await api.unit(uid);
  api.undo(`вернуть «${was.name}»`, async () => {
    const now = await api.unit(uid);
    const all = again(was.properties, now.properties) as Tree;
    const changed = Object.entries(all).filter(([k]) => diff(was.properties[k], now.properties[k]).length);
    if (now.name !== was.name || changed.length)
      await api.patch(uid, { name: was.name, properties: Object.fromEntries(changed) });
  });
}

export interface Card {
  page: Page;
  api: Api;
  uid: string;
  /** Как объект называет таблица: «neural», «Axis M7016» */
  kind: string;
  /** Части карточки: вкладки, раскрытые зоны. Круг меняет их по очереди. Своя таблица — когда подписи повторяются */
  pages: { open: () => Promise<Locator>; table?: Row[] }[];
  table: Row[];
  /** Только эти разделы: остальные проверяет другой сценарий */
  sections?: string[];
  /** Чем становится составное поле, когда меняют одну его часть, а на сервере поля нет */
  whole: Record<string, unknown>;
  /** Что ещё не должно измениться: другие объекты рядом */
  others: () => Promise<Tree>;
  /** Действие до круга, которого таблица не описывает: добавить строку, открыть раздел */
  before?: (round: number, scope: Locator) => Promise<void>;
}
interface Want {
  at: string;
  value: unknown;
  /** Часть карточки, поле в ней и что оно показывает */
  part: number;
  key: string;
  what?: What;
  shows: string;
  /** Видно ли поле перед «Применить» и можно ли его менять: после перезагрузки должно быть так же */
  state?: State;
}
type State = "нет" | "только для чтения" | "есть";
const stateOf = (f: Shown | undefined): State => (!f ? "нет" : f.off ? "только для чтения" : "есть");
/** Что система говорит об объекте: описание полей и имена того, на что поля ссылаются (Row.names) */
interface About {
  schema: Schema;
  names: Record<"unit" | "device", Map<string, string>>;
  /** Подписи вариантов поля из контракта, и у поля, которое появляется по условию */
  labels: (at: string) => Record<string, { text?: string }>;
}
async function about(api: Api, uid: string): Promise<About> {
  const unit = await api.unit(uid);
  // Сервер называет сам объект или камера, на которой он стоит
  let at = unit;
  while (at.parentId && typeof at.properties["serverId"] !== "string") at = await api.unit(at.parentId);
  const server = at.properties["serverId"];
  const devices = typeof server === "string" ? ((await api.unit(server)).properties["computeDevices"] ?? []) : [];
  const kind = (await api.kinds()).find((k) => k.kind === unit.kind)?.schema;
  const labels = (field: string, x: unknown): Record<string, { text?: string }> | undefined => {
    if (Array.isArray(x)) return x.map((one) => labels(field, one)).find(Boolean);
    if (!isTree(x)) return undefined;
    const own = (x["properties"] as Record<string, Schema> | undefined)?.[field]?.["x-enum-labels"];
    return own ?? labels(field, [x["allOf"], x["then"], x["else"]]);
  };
  const units = [...(await api.units("kind=camera")), ...(await api.units("kind=recognizer.ext"))];
  return {
    schema: await unitSchema(api, unit),
    labels: (field) => labels(field, kind) ?? {},
    names: {
      unit: new Map(units.map((u) => [u.uid, u.name])),
      device: new Map((devices as { id: string; name: string }[]).map((d) => [d.id, d.name])),
    },
  };
}
const keyOf = (f: Shown) => `${f.what}|${f.section}|${f.group}|${f.label}`;

/** То же поле после правки. Подпись бывает именем объекта, заголовок раздела считает правки: тогда — по полю контракта */
const same = (all: Shown[], table: Row[], kind: string, w: Pick<Want, "key" | "what" | "at">) =>
  all.find((x) => keyOf(x) === w.key) ?? all.find((x) => x.what === w.what && rowOf(table, kind, x)?.at === w.at);

/** Раскрыть всё, что свёрнуто */
async function unfold(scope: Locator) {
  const closed = scope.locator("details:not([open]) > summary");
  for (let n = await closed.count(); n > 0; n--) await closed.first().click();
}

/** Три круга правок. Возвращает поля, которые карточка сохранила, и чего о ней не знает таблица */
export async function walkCard(card: Card): Promise<{ saved: Set<string>; unknown: Set<string> }> {
  const { page, api, uid, kind } = card;
  const mine = (all: Shown[]) => all.filter((f) => !card.sections || card.sections.includes(f.section));
  const saved = new Set<string>();
  const unknown = new Set<string>();
  const known = await about(api, uid);
  const { schema } = known;
  const now = async () => treeOf(await api.unit(uid), schema);
  const tag = api.mark("я").slice(2);
  // Карточка дочитывает части по одной: поле, прочитанное раньше, успело бы сдвинуться
  const reading = new Set<unknown>();
  page.on("request", (r) => {
    if (r.method() === "GET" && r.resourceType() === "fetch" && !/\/events\b/.test(r.url())) reading.add(r);
  });
  page.on("requestfinished", (r) => reading.delete(r));
  page.on("requestfailed", (r) => reading.delete(r));
  const quiet = async () => {
    for (let calm = 0, all = 0; calm < 3 && all < 200; calm = reading.size ? 0 : calm + 1, all++)
      await page.waitForTimeout(50);
  };

  /** Карточка ответила на щелчок запросом (список файлов) — прочитать её после ответа */
  const settled = async (scope: Locator) => {
    const all = await readFields(scope);
    if (!reading.size) return all;
    await quiet();
    return readFields(scope);
  };

  const lost: string[] = [];
  let rounds = 3;
  for (let round = 0; round < rounds; round++) {
    const was = await now();
    const others = await card.others();
    const wants = new Map<string, Want>();
    for (const [part, { open, table = card.table }] of card.pages.entries()) {
      const scope = await open();
      await quiet();
      await unfold(scope);
      await card.before?.(round, scope);
      const seen = new Set<string>();
      for (;;) {
        const all = mine(await settled(scope));
        // Выключатель прячет свои поля: во втором круге идём снизу вверх, чтобы успеть изменить их до него
        const f = (round === 1 ? all.toReversed() : all).find((x) => !x.off && !seen.has(keyOf(x)));
        if (!f) break;
        seen.add(keyOf(f));
        const row = rowOf(table, kind, f);
        if (!row) {
          unknown.add(nameOf(f));
          continue;
        }
        if (row.skip !== undefined) continue;
        const twins = all.filter((x) => {
          const r = rowOf(table, kind, x);
          return r?.at === row.at && r.skip === undefined;
        });
        if (twins.length > 1 && row.twice === undefined)
          unknown.add(`${twins.map(nameOf).join("» и «")}» — оба ${row.at}, «`);
        if (wants.has(row.at)) continue;
        // Составное поле убрали: правка его части завела бы его снова
        if ([...wants.values()].some((w) => w.value === null && row.at.startsWith(`${w.at}.`))) continue;
        if (row.object && (f.value === "on") === (round !== 1)) continue;
        const { value, shows, needs } = await change(scope, f, row, round, seen.size, tag, known);
        rounds = Math.max(rounds, needs ?? 0);
        const after = same(await settled(scope), table, kind, { key: keyOf(f), what: f.what, at: row.at });
        // Поле, которое не держит ввод: на сервере его нет, и отказа тоже нет — видно только здесь
        if (!after || !alike(f.what, after.value, shows))
          lost.push(`круг ${String(round + 1)}: «${nameOf(f)}»: ввели «${shows}», показывает «${after?.value ?? "—"}»`);
        if (twins.length > 1)
          for (const x of (await readFields(scope)).filter((x) => rowOf(table, kind, x)?.at === row.at))
            if (!alike(x.what, x.value, shows))
              lost.push(`«${nameOf(x)}»: показывает «${x.value}», а рядом «${shows}»`);
        // Составное поле убрали целиком: что ввели в его части, ушло вместе с ним
        if (value === null) for (const at of wants.keys()) if (at.startsWith(`${row.at}.`)) wants.delete(at);
        wants.set(row.at, { at: row.at, value, part, key: keyOf(f), what: f.what, shows: after?.value ?? shows });
        if (value === false)
          for (const at of row.clears ?? []) wants.set(at, { at, value: null, part, key: "", shows: "" });
        await fixFile(scope, table, kind, wants, part, known);
      }
      const left = mine(await settled(scope));
      for (const w of wants.values()) if (w.part === part) w.state = stateOf(same(left, table, kind, w));
    }
    let next = was;
    for (const w of wants.values()) {
      const [root = ""] = w.at.split(".");
      if (next[root] === undefined && w.at !== root && card.whole[root] !== undefined)
        next = { ...next, [root]: card.whole[root] };
      next = place(next, w.at, w.value);
    }
    expect(lost, "поле держит то, что ввели").toEqual([]);
    const want = even(withDefaults(next, schema)) as Tree;
    await apply(page, `круг ${String(round + 1)}`, card.table);
    // Ввели умолчание — консоль поле снимает. Это то же самое, только если карточка потом показывает введённое
    const dropped = new Set<string>();
    const got = async () => {
      let tree = await now();
      dropped.clear();
      for (const [root, value] of Object.entries(card.whole))
        if (tree[root] === undefined && !diff(want[root], value).length) tree = place(tree, root, value);
      for (const w of wants.values())
        if (w.value !== null && take(tree, w.at) === undefined) {
          dropped.add(w.key);
          tree = place(tree, w.at, w.value);
        }
      return even(withDefaults(tree, schema));
    };
    await expect
      .poll(async () => diff(want, await got()), {
        message: `круг ${String(round + 1)}: на сервере то, что ввёл человек, и ничего другого`,
        timeout: wait(8_000),
      })
      .toEqual([]);
    expect(diff(others, await card.others()), `круг ${String(round + 1)}: другие объекты не изменились`).toEqual([]);
    for (const w of wants.values()) if (w.key && diff(take(was, w.at), take(want, w.at)).length) saved.add(w.at);

    await page.reload();
    for (const [part, { open, table = card.table }] of card.pages.entries()) {
      await expect
        .poll(
          async () => {
            const scope = await open();
            await unfold(scope);
            const all = mine(await readFields(scope));
            const here = [...wants.values()].filter((w) => w.part === part);
            return here.flatMap((w) => {
              const f = same(all, table, kind, w);
              if (!f && dropped.has(w.key)) return [`${w.at}: на сервере поля нет, и на карточке его тоже нет`];
              if (stateOf(f) !== w.state)
                return [`${w.at}: поле до «Применить» — ${w.state ?? ""}, теперь — ${stateOf(f)}`];
              if (!f) return [];
              return f.value === w.shows ? [] : [`«${f.label}»: ввели «${w.shows}», показывает «${f.value}»`];
            });
          },
          {
            message: `круг ${String(round + 1)}: после перезагрузки карточка показывает введённое`,
            timeout: wait(8_000),
          },
        )
        .toEqual([]);
    }
  }
  return { saved, unknown };
}

/** Слова контракта, которые план показывает вместо подписей: имя поля и значение варианта, у которого есть подпись */
async function codesIn(plan: Locator, table: Row[]): Promise<string[]> {
  const rows = await plan
    .getByRole("row")
    .evaluateAll((all) =>
      (all as unknown as { cells: Iterable<{ textContent: string }> }[]).map((r) =>
        [...r.cells].map((c) => c.textContent.trim()),
      ),
    );
  return rows.flatMap(([, name = "", ...cells]) => {
    if (/^[a-z][\w.]*$/.test(name)) return [`поле «${name}»`];
    const label = name.split(": ").at(-1) ?? name;
    const codes = table
      .filter((r) => (typeof r.label === "string" ? r.label === label : r.label.test(label)))
      .flatMap((r) => Object.entries(r.codes ?? {}))
      .flatMap(([text, code]) => (typeof code === "string" && code !== text ? [code] : []));
    const said = cells.flatMap((c) => c.split(", ")).filter((c) => codes.includes(c));
    return said.map((c) => `${name}: «${c}»`);
  });
}

/** План и «Применить». Сервер не принял — в ошибке его слова */
export async function apply(page: Page, what: string, table: Row[] = []) {
  const show = page.getByRole("button", { name: /^Показать план \([1-9]/ });
  await show.click({ timeout: wait(3_000) }).catch(async () => {
    const alerts = await page.locator("main [role=alert]").allInnerTexts();
    throw new Error(`${what}: плана нет. ${alerts.join(" · ")}`);
  });
  const plan = page.getByRole("dialog");
  const go = plan.getByRole("button", { name: /^Применить \([1-9]/ });
  await expect(go).toBeVisible();
  expect(await codesIn(plan, table), `${what}: слова контракта в плане`).toEqual([]);
  await go.click({ timeout: wait(6_000) }).catch(async () => {
    throw new Error(`${what}: сервер не принял план.\n${await plan.innerText()}`);
  });
  await expect(page.getByText(/^Применено: /)).toBeVisible();
}

/** Файл нейросети работает не на каждом процессоре: карточка об этом говорит, человек берёт следующий файл */
async function fixFile(
  scope: Locator,
  table: Row[],
  kind: string,
  wants: Map<string, Want>,
  part: number,
  known: About,
) {
  const alert = scope.locator("[role=alert]").filter({ hasText: /работает только/ });
  for (let n = 0; n < 8 && (await alert.count()) > 0; n++) {
    const all = await readFields(scope);
    const says = await alert.first().innerText();
    const files = all.filter((x) => x.what === "select" && /^Файл/.test(x.label) && !x.off);
    const f = files.find((x) => x.value && says.includes(x.value.split(" ")[0] ?? "")) ?? files[0];
    const row = f && rowOf(table, kind, f);
    if (!f || !row) return;
    const { value, shows } = await change(scope, f, { ...row, enter: [null, null, null] }, 0, 0, "", known);
    const after = same(await readFields(scope), table, kind, { key: keyOf(f), what: f.what, at: row.at });
    wants.set(row.at, { at: row.at, value, part, key: keyOf(f), what: f.what, shows: after?.value ?? shows });
  }
}

/** Показывает ли поле то, что ввели: число — с точностью до знаков, которые оно пишет */
const alike = (what: What, shown: string, entered: string) =>
  what === "number" || what === "range"
    ? shown !== "" && Math.abs(Number(shown) - Number(entered)) < 0.51 * 10 ** -(shown.split(".")[1]?.length ?? 0)
    : shown === entered;

/** В каких кругах выбирать вариант списка: у каждого свой набор кругов, и в каждом круге что-то выбрано. Тогда видно
 * любые два перепутанных варианта. Место в числе — номер круга справа */
const TURNS = [0b011, 0b101, 0b110, 0b111, 0b001, 0b010, 0b100];
const turns = (n: number, all: number) =>
  all === 1 ? 0b111 : n < TURNS.length ? (TURNS[n] ?? 0) : 0b1000 + (n - TURNS.length ? (TURNS[n - 8] ?? 0) : 0);

/** Изменить поле. Ответ — что должно оказаться на сервере, что поле должно показывать и сколько кругов ему нужно */
async function change(
  scope: Locator,
  f: Shown,
  row: Row,
  round: number,
  n: number,
  tag: string,
  { schema, names, labels }: About,
): Promise<{ value: unknown; shows: string; needs?: number }> {
  const el = (at: number) => scope.locator(FIELD).nth(at);
  const wrong = (why: string) => new Error(`«${nameOf(f)}»: ${why}`);
  const listed = f.options.filter(
    (o) => (row.some === undefined || o.text in (row.codes ?? {})) && !(o.text in (row.without ?? {})),
  );
  /** Значение контракта за вариантом. Берём его не у консоли: из таблицы или из имён системы, и сверяем с консолью */
  const codeOf = (o: Option): unknown => {
    if (row.codes) {
      if (!(o.text in row.codes)) throw wrong(`варианта «${o.text}» нет в таблице`);
      const code = (row.codes[o.text] ?? null) as string | number | boolean | null;
      // Пустого значения у пункта списка бывает и слово: «none»
      if (f.what === "select" && !(code === null ? ["", "none"] : [String(code)]).includes(o.value))
        throw wrong(`вариант «${o.text}» запишет «${o.value}», а не «${String(code)}»`);
      return code;
    }
    if (o.value === "") return null;
    const name =
      row.names === "unit" || row.names === "device"
        ? names[row.names].get(o.value)
        : row.names === "file"
          ? o.value.split("/").at(-1)
          : row.names === "label"
            ? labels(row.at)[o.value]?.text
            : row.names && o.value;
    if (name === undefined) throw wrong(`в таблице не сказано, что значит «${o.text}» («${o.value}»)`);
    if (o.text !== name && !o.text.startsWith(`${name} · `) && !o.text.startsWith(`${name} — `))
      throw wrong(`вариант «${o.text}» запишет «${o.value}», а это «${name}»`);
    return o.value;
  };
  switch (f.what) {
    case "switch": {
      const on = round !== 1;
      if ((f.value === "on") !== on) await el(f.at).click();
      return { value: row.object ? (on ? row.object : null) : on, shows: on ? "on" : "off" };
    }
    case "select":
    case "radio":
    case "press":
    case "checks": {
      listed.forEach(codeOf);
      const all = listed.filter((o) => !o.off);
      // Четыре круга различают 15 вариантов: из длинного списка берём столько же, через равные места
      const every = row.many ? Math.ceil(all.length / 15) : 1;
      const free = all.filter((_, i) => i % every === 0);
      if (row.many) {
        const needs = free.length > TURNS.length ? 4 : 3;
        const mine = free.filter((_, i) => (turns(i, free.length) >> (round % needs)) & 1);
        // Сначала добавить, потом снять: последний вариант снять нельзя
        for (const o of free) if (mine.includes(o) && !o.on) await el(o.at).click();
        for (const o of f.options) if (!mine.includes(o) && o.on) await el(o.at).click();
        return {
          value: mine.map(codeOf),
          shows: mine
            .map((o) => o.text)
            .toSorted()
            .join(", "),
          needs,
        };
      }
      const at = free.findIndex((o) => o.on);
      const asked = row.enter?.[round % 3];
      const next = asked ? free.find((o) => o.text === asked) : free[(at + 1) % free.length];
      if (!next) throw wrong("нет вариантов");
      if (f.what === "select") await el(f.at).selectOption(next.value);
      else await el(next.at).click();
      // Значение кнопки на странице не видно: выбрать надо каждую
      return { value: codeOf(next), shows: next.text, needs: f.what === "select" ? 3 : free.length };
    }
    case "text": {
      const text = row.enter?.[round % 3] ?? `${f.label} ${tag}${String(round)}`.slice(0, 60);
      await el(f.at).fill(text);
      await el(f.at).blur();
      return { value: row.as ? row.as(text) : text, shows: text };
    }
    default: {
      const { minimum, maximum } = schemaAt(schema, row.at) ?? {};
      for (const [own, limit] of [
        [f.min, minimum],
        [f.max, maximum],
      ] as const)
        if (
          row.limits === undefined &&
          own !== null &&
          limit !== undefined &&
          Math.abs(own - limit * (row.per ?? 1)) > 1e-6
        )
          throw wrong(`предел на экране ${String(own)}, в контракте ${String(limit)}`);
      const entered = Number(row.enter?.[round % 3] ?? numberFor(f, round % 3, n));
      await el(f.at).fill(String(entered));
      await el(f.at).blur();
      return { value: row.as ? row.as(String(entered)) : entered / (row.per ?? 1), shows: String(entered) };
    }
  }
}
/** Круги: своё число у каждого поля, наибольшее, наименьшее */
function numberFor(f: Shown, round: number, n: number) {
  const { min, max, step } = f;
  if (min === null || max === null)
    throw new Error(`«${nameOf(f)}»: у числа нет пределов, назовите значения в таблице`);
  if (round > 0) return round === 1 ? max : min;
  // Доли не повторяются: перепутанные поля видно по значению
  const own = min + (max - min) * (0.2 + 0.6 * ((n * 0.618034) % 1));
  const exact = step || 0.01;
  return Math.round((min + Math.round((own - min) / exact) * exact) * 1000) / 1000;
}

/** Чего карточка не сохраняет и почему. Поля — через пробел; вид «*» — каждый, у которого поле есть */
interface Untested {
  why: string;
  kinds: string[];
  fields: string;
}
/** Поля вида из списка рядом со сценарием */
export function untestedIn(file: string) {
  const all = JSON.parse(readFileSync(path.join(import.meta.dirname, file), "utf8")) as Untested[];
  return (kind: string) => new Set(all.filter((x) => x.kinds.includes(kind)).flatMap((x) => x.fields.split(" ")));
}
/** Поле или его часть среди сохранённых */
export const under = (at: string, saved: Iterable<string>) =>
  [...saved].some((x) => x === at || x.startsWith(`${at}.`));
/** Каждое поле карточка сохранила, или оно в списке file с причиной */
export function complete(file: string, kind: string, fields: string[], saved: Set<string>, unknown: Set<string>) {
  const [own, any] = [untestedIn(file)(kind), untestedIn(file)("*")];
  const failed = [
    ...[...unknown].map((x) => `${kind}: на карточке есть «${x}», а в таблице такого поля нет`),
    ...fields
      .filter((at) => !under(at, saved) && !own.has(at) && !any.has(at))
      .map((at) => `${kind}: карточка не сохраняет ${at}, в ${file} его нет`),
    ...[...own]
      // Список — о наборе demo: у другого сервера и набора вид бывает короче
      .filter((at) => under(at, saved) || (strict && !fields.includes(at)))
      .map((at) => `${kind}: ${under(at, saved) ? "карточка сохраняет" : "у вида больше нет"} ${at}: снимите поле`),
    ...[...any].filter((at) => under(at, saved)).map((at) => `${kind}: карточка сохраняет ${at}: снимите поле`),
  ];
  expect(failed, "каждое поле вида проверено или названо с причиной").toEqual([]);
}
