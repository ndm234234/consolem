import type { Locator, Page } from "@playwright/test";
import { type Api, expect, foreign, night, openConsole, strict, test, type Unit, wait } from "./goal.ts";
import { contract, diff, omit, type Schema, type Tree } from "./options-state.ts";

// Ц-6, часть 2 (docs/tests-reorg.md, раздел 10): заказ экспорта. Человек заполняет каждое поле каждой вкладки — в нескольких
// заказах, чтобы дошла очередь до каждого значения каждого списка — и нажимает «Экспорт». В задании на сервере ровно то,
// что введено: лишнего поля, потерянного или перепутанного — нет. Затем «Ещё раз с этими настройками»: форма показывает те
// же значения и собирает тот же заказ. Подпись поля → поле заказа знает эта таблица, а не код консоли.
// Идёт ночью («Карта тестов», GOALS_FIELDS=1), как fields.spec.ts.

interface Named {
  id: string;
  label?: string;
}
interface Reference {
  formats: { id: string; kind: "video" | "frame"; codecs: string[]; softTitles: boolean; singleFile: string }[];
  compression: Named[];
  resolutions: Named[];
  fpsDivisors: number[];
  titleFields: string[];
  fonts: { id: string; sizes: number[] }[];
  privacyModes: string[];
  limits: { maxFileMbDefault: number; maxFileMbMax: number; bookmarkPadSec: number };
}
interface Job {
  id: string;
  state: string;
  request: Tree;
  retryOf?: string;
}
const FORMATS = ["mkv", "mp4", "avi", "jpg", "pdf"] as const;
/** Заказов у формата: признаки-флажки различимы за три, четвёртый — без титров и дополнений */
const ORDERS = 4;

type By = "select" | "number" | "check" | "color";
interface Field {
  tab: RegExp;
  label: string;
  /** Где поле в заказе */
  at: string;
  by: By;
  /** Поле только у видео */
  video?: true;
  /** Без этой возможности сервера поля нет */
  needs?: string;
  /** Значения по кругу: что вводят и что хранит сервер */
  values: [enter: string, saved: unknown][];
}
/** Что умеет сервер и что есть у камер */
interface Able {
  has: (feature: string) => boolean;
  /** У камеры есть звук */
  sound: boolean;
  /** Вторая камера с записью за то же время */
  pair: boolean;
}
const ALL: Able = { has: () => true, sound: true, pair: true };
const CODECS: Record<string, string> = { source: "По умолчанию", mpeg4: "MPEG4", mjpeg: "MJPEG", h264: "H.264" };
const TITLES: Record<string, string> = {
  dateTime: "Дата и время",
  shortName: "Короткое имя камеры",
  cameraName: "Имя камеры",
  coordinates: "Координаты камеры",
  user: "Имя пользователя",
  bookmark: "Закладка",
};
const HIDE: Record<string, string> = { none: "Не скрывать", hide: "Скрыть", invert: "Инвертировать и скрыть" };
/** Чего в форме заказа задать нельзя, и почему это не ошибка сценария */
const NOT_HERE: Record<string, string> = {
  idempotencyKey: "ключ повтора ставит сама консоль: e2e/react/foreign-edits.spec.ts",
  source: "живой кадр открывают с «Просмотра» камеры: свой сценарий ниже",
  "cameras.area": "область выделяют на «Просмотре» камеры: свой сценарий ниже",
  "cameras.archiveId": "выбора архива в консоли нет: его выбирает сервер",
  bookmarkId: "заказ из закладки: свой сценарий ниже",
  "supervisor.login": "второго человека требуют права: e2e/react/export.spec.ts, стенд",
  "supervisor.password": "второго человека требуют права: e2e/react/export.spec.ts, стенд",
  destination: "облака на стенде нет: destinations — только download",
  "special.player": "плеера нет ни у одного формата стенда",
};

/** Ошибки консоли, которые сценарий уже нашёл (docs/tests-reorg.md, Ц-6, часть 2). Консоль должна ошибаться именно
 * так; повела себя верно — ошибку исправили, строку снимите. */
const KNOWN = {
  "titles · Ещё раз": "заказ был без титров, а «Ещё раз с этими настройками» включает титр «Дата и время»",
  "password · Повторить неудачные":
    "у заказа был пароль, а повтор уходит без него: консоль о пароле не спрашивает, новый файл не защищён",
  "quality.speed=0.5": "скорость меньше 1 стоит в поле, а в заказ не попадает: видео будет с обычной скоростью",
  "quality.speed=0": "скорость 0 стоит в поле, а в заказ не попадает: видео будет с обычной скоростью",
  "quality.maxFps=12.6": "в поле 12.6, а в заказе 13",
  "titles.backgroundAlpha=150": "после 100 в поле остаётся 150, а в заказе 100",
} as const;
/** Число, которое при этом уходит в заказ */
const SENT: Partial<Record<keyof typeof KNOWN, number>> = {
  "quality.speed=0.5": 1,
  "quality.speed=0": 1,
  "quality.maxFps=12.6": 13,
  "titles.backgroundAlpha=150": 100,
};
const known = (name: keyof typeof KNOWN) =>
  test.info().annotations.push({ type: "известная ошибка", description: `${name}: ${KNOWN[name]}` });

const label = ({ id, label: text }: Named) => text ?? id;
/** n-й заказ: включён ли признак с этим номером. Коды разные — перепутанные признаки видны; четвёртый заказ — без всех */
const bit = (code: number, n: number) => n % ORDERS < 3 && ((code >> (n % ORDERS)) & 1) === 1;
const flags = (code: number): [string, unknown][] =>
  Array.from({ length: ORDERS }, (_, n) => (bit(code, n) ? ["on", true] : ["off", false]));

function fieldsOf(ref: Reference): Field[] {
  const quality = /^Качество/;
  const special = /^Специальные опции/;
  const titles = /^Титры/;
  return [
    {
      tab: quality,
      label: "Уровень сжатия",
      at: "quality.compression",
      needs: "exportTranscode",
      by: "select",
      video: true,
      values: ref.compression.map((x) => [label(x), x.id]),
    },
    {
      tab: quality,
      label: "Разрешение",
      at: "quality.resolution",
      needs: "exportTranscode",
      by: "select",
      values: ref.resolutions.map((x) => [label(x), x.id]),
    },
    {
      tab: quality,
      label: "Частота кадров",
      at: "quality.fpsDivisor",
      needs: "exportTranscode",
      by: "select",
      video: true,
      values: ref.fpsDivisors.map((n) => [n === 1 ? "Исходная" : `1/${String(n)} исходной`, n]),
    },
    {
      tab: special,
      label: "Экспортировать звук",
      at: "special.audio",
      needs: "exportAudio",
      by: "check",
      video: true,
      values: flags(5),
    },
    {
      tab: special,
      label: "Максимальный размер файла, МБ",
      at: "special.maxFileMb",
      by: "number",
      video: true,
      values: [1, 1500, ref.limits.maxFileMbMax, 700].map((n) => [String(n), n]),
    },
    {
      tab: special,
      label: "Прореживание, кадр/с",
      at: "quality.maxFps",
      needs: "exportTranscode",
      by: "number",
      video: true,
      values: [0, 1, 12, 25].map((n) => [String(n), n]),
    },
    {
      tab: special,
      label: "Скорость видео",
      at: "quality.speed",
      needs: "exportTranscode",
      by: "number",
      video: true,
      values: [4, 1, 1.5, 16].map((n) => [String(n), n]),
    },
    {
      tab: /^Выделение/,
      label: "Добавить маркеры закладки",
      at: "highlight.bookmarks",
      needs: "exportTracks",
      by: "check",
      values: flags(6),
    },
    {
      tab: /^Конфиденциальность/,
      label: "Скрыть обнаруженные объекты",
      at: "privacy.mode",
      needs: "exportPrivacy",
      by: "select",
      values: ref.privacyModes.map((id) => [HIDE[id] ?? id, id]),
    },
    ...ref.titleFields.map((id, i): Field => ({
      tab: titles,
      label: TITLES[id] ?? id,
      at: `titles.fields=${id}`,
      needs: "exportTitles",
      by: "check",
      values: flags(i + 1),
    })),
    {
      tab: titles,
      label: "Шрифт",
      at: "titles.font",
      needs: "exportTitles",
      by: "select",
      values: ref.fonts.flatMap(({ id, sizes }) =>
        sizes.map((size): [string, unknown] => [`${id}, ${String(size)}`, { family: id, size }]),
      ),
    },
    {
      tab: titles,
      label: "Цвет шрифта",
      at: "titles.color",
      needs: "exportTitles",
      by: "color",
      values: ["#ffcc00", "#ffffff", "#0a0b0c"].map((x) => [x, x]),
    },
    {
      tab: titles,
      label: "Цвет фона",
      at: "titles.background",
      needs: "exportTitles",
      by: "color",
      values: ["#102030", "#000000", "#fefdfc"].map((x) => [x, x]),
    },
    {
      tab: titles,
      label: "Прозрачность фона, %",
      at: "titles.backgroundAlpha",
      needs: "exportTitles",
      by: "number",
      values: [0, 100, 37].map((n) => [String(n), n]),
    },
    {
      tab: titles,
      label: "Добавить титры источника событий",
      at: "titles.eventSource.on",
      needs: "exportEventTitles",
      by: "check",
      values: flags(3),
    },
  ];
}
const OVERLAY = { soft: "Программные титры", burned: "Вшитые титры" } as const;

/** Один заказ: что ввести в каждое поле */
interface Order {
  format: Reference["formats"][number];
  codec: string;
  fields: { field: Field; enter: string; saved: unknown }[];
  overlay: keyof typeof OVERLAY;
  eventOverlay: keyof typeof OVERLAY;
  /** Две камеры; true/false — «Один файл» */
  single: boolean | null;
  cameras: number;
  periods: number;
  print: boolean;
}
const usable = (f: Field, { has, sound }: Able) =>
  (!f.needs || has(f.needs)) &&
  (f.at !== "special.audio" || sound) &&
  (!f.at.startsWith("titles.") || has("exportTitles"));
/** Вид титров: шрифт, цвета, прозрачность */
const LOOK = /^titles\.(font|color|background)/;
/** Все заказы: номер заказа — свой, поэтому длинные списки проходят по кругу через все форматы */
function ordersOf(ref: Reference, able: Able): Order[] {
  const { has, pair } = able;
  let n = 0;
  let looks = 0;
  return FORMATS.flatMap((id) => {
    const format = ref.formats.find((f) => f.id === id);
    if (!format || !has(format.kind === "video" ? "exportVideo" : "exportFrame")) return [];
    return Array.from({ length: ORDERS }, (_, i): Order => {
      const at = n++;
      const video = format.kind === "video";
      const two = video && i < 2 && pair && has("exportMultiCamera");
      const pick = (field: Field, k: number) => {
        const [enter, saved] = field.values[k % field.values.length] ?? ["", null];
        return { field, enter, saved };
      };
      const mine = fieldsOf(ref).filter((f) => (video || !f.video) && usable(f, able));
      // У признаков круг — заказы формата, у списков — все заказы подряд
      const fields = mine.filter((f) => !LOOK.test(f.at)).map((f) => pick(f, f.by === "check" ? i : at));
      // Без титров их вид до сервера не доходит: у него свой круг, только по заказам с титрами
      if (fields.some((f) => f.field.at.startsWith("titles.") && f.saved === true)) {
        const look = looks++;
        fields.push(...mine.filter((f) => LOOK.test(f.at)).map((f) => pick(f, look)));
      }
      return {
        format,
        codec: (has("exportTranscode") && format.codecs[i % format.codecs.length]) || "source",
        fields,
        overlay: video && format.softTitles && i % 2 === 0 ? "soft" : "burned",
        eventOverlay: video && format.softTitles && i % 2 === 1 ? "soft" : "burned",
        single: two && has("exportSingleFile") && format.singleFile === "tracks" ? i === 0 : null,
        cameras: two ? 2 : 1,
        periods: video && has("exportMultiPeriod") ? 1 + (i % 3) : 1,
        print: id === "jpg" && i === 1 && ref.formats.some((f) => f.id === "pdf"),
      };
    });
  });
}

// ── Заказ на сервере ──

const obj = (x: unknown) => (typeof x === "object" && x !== null ? x : {}) as Tree;
const list = (x: unknown) => (Array.isArray(x) ? (x as unknown[]) : []);
const ms = (x: unknown) => (typeof x === "string" ? Date.parse(x) : x);
const lower = (x: unknown) => (typeof x === "string" ? x.toLowerCase() : x);
/** Заказ с умолчаниями: «не прислали» и «прислали умолчание» — одно и то же. Незнакомые поля остаются: они видны */
function whole(request: Tree, ref: Reference): Tree {
  const rest = omit(request, "idempotencyKey", "password", "supervisor");
  const titles = obj(rest["titles"]);
  const event = obj(titles["eventSource"]);
  const none = !list(titles["fields"]).length && event["on"] !== true;
  return {
    source: "archive",
    destination: "download",
    ...rest,
    periods: list(rest["periods"]).map((p) => [ms(obj(p)["from"]), ms(obj(p)["to"])]),
    at: ms(rest["at"]) ?? null,
    quality: {
      codec: "source",
      compression: "default",
      resolution: "source",
      fpsDivisor: 1,
      maxFps: 0,
      speed: 1,
      ...obj(rest["quality"]),
    },
    special: { player: false, audio: false, maxFileMb: ref.limits.maxFileMbDefault, ...obj(rest["special"]) },
    highlight: {
      bookmarks: false,
      ...obj(rest["highlight"]),
      detectorIds: list(obj(rest["highlight"])["detectorIds"]).toSorted(),
    },
    privacy: { mode: "none", ...obj(rest["privacy"]) },
    titles: none
      ? null
      : {
          ...titles,
          fields: list(titles["fields"]).toSorted(),
          color: lower(titles["color"]),
          background: lower(titles["background"]),
          eventSource: event["on"] === true ? event : null,
        },
  };
}
interface Entered {
  order: Order;
  cameras: Unit[];
  periods: [from: number, to: number][];
  detectors: Unit[];
  name: string;
  comment: string;
  password: string;
}
/** Каким заказ должен дойти до сервера */
function wanted({ order, cameras, periods, detectors, name, comment }: Entered, ref: Reference): Tree {
  const video = order.format.kind === "video";
  const value = (at: string) => order.fields.find((f) => f.field.at === at)?.saved;
  const part = (at: string) =>
    Object.fromEntries(
      order.fields
        .filter(({ field }) => field.at.startsWith(`${at}.`) && !field.at.includes("="))
        .map(({ field, saved }) => [field.at.slice(at.length + 1), saved]),
    );
  const on = value("titles.eventSource.on") === true;
  const look = omit(part("titles"), "eventSource.on");
  const at = (n: number | undefined) => new Date(n ?? 0).toISOString();
  return whole(
    {
      mode: video ? "video" : "frame",
      format: order.print ? "pdf" : order.format.id,
      cameras: cameras.map((c) => ({ uid: c.uid })),
      ...(video
        ? { periods: periods.map(([from, to]) => ({ from: at(from), to: at(to) })) }
        : { at: at(periods[0]?.[0]) }),
      name,
      comment,
      ...(order.single !== null && { singleFile: order.single }),
      quality: { ...part("quality"), ...(video && { codec: order.codec }) },
      special: part("special"),
      highlight: { ...part("highlight"), detectorIds: detectors.map((d) => d.uid) },
      privacy: part("privacy"),
      titles: {
        ...look,
        fields: order.fields.flatMap(({ field, saved }) => {
          const [, id] = field.at.split("titles.fields=");
          return id !== undefined && saved === true ? [id] : [];
        }),
        overlay: order.overlay,
        eventSource: on ? { on: true, overlay: order.eventOverlay } : { on: false },
      },
    },
    ref,
  );
}

// ── Руки человека ──

const main = (page: Page) => page.getByRole("main");
const tab = (page: Page, name: RegExp) => main(page).getByRole("tab", { name });
const send = (page: Page, print = false) =>
  main(page).getByRole("button", { name: print ? "Печать" : "Экспорт", exact: true });
/** Поле вкладки. «Разрешение видео» и «Разрешение кадра» — одно поле */
const control = (page: Page, f: Field) =>
  main(page).getByLabel(f.label === "Разрешение" ? /^Разрешение (видео|кадра)$/ : f.label, {
    exact: true,
  });
async function shown(page: Page, f: Field): Promise<string> {
  const c = control(page, f);
  if (f.by === "select") return c.locator("option:checked").innerText();
  if (f.by === "check") return (await c.isChecked()) ? "on" : "off";
  return c.inputValue();
}
async function enter(page: Page, f: Field, value: string) {
  const c = control(page, f);
  if (f.by === "select") await c.selectOption({ label: value });
  else if (f.by === "check") await c.setChecked(value === "on");
  else await c.fill(value);
  if (f.by === "number") await c.press("Enter");
}
/** Время в поле — по часам системы */
const clock = (zone: string | undefined) => {
  const format = new Intl.DateTimeFormat("ru-RU", { dateStyle: "short", timeStyle: "medium", timeZone: zone });
  return (at: number) => {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat("ru-RU", {
        ...(format.resolvedOptions().timeZone && { timeZone: format.resolvedOptions().timeZone }),
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
        .formatToParts(at)
        .map((x) => [x.type, x.value]),
    );
    return `${p["day"] ?? ""}.${p["month"] ?? ""}.${p["year"] ?? ""} ${p["hour"] ?? ""}:${p["minute"] ?? ""}:${p["second"] ?? ""}`;
  };
};
const enterTime = async (field: Locator, text: string) => {
  await field.fill(text);
  await field.press("Enter");
  await expect(field).toHaveValue(text);
};
async function openExport(page: Page) {
  await page.getByRole("tab", { name: "Экспорт", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Новая выгрузка");
}
async function pickCameras(page: Page, cameras: Unit[]) {
  await main(page).getByRole("button", { name: "Добавить камеры" }).click();
  for (const c of cameras) {
    await page.getByRole("searchbox", { name: "Поиск камеры" }).fill(c.name);
    await page.getByRole("checkbox", { name: c.name, exact: true }).check();
  }
  await page.keyboard.press("Escape");
  await expect(main(page).locator(".exp-cam")).toHaveCount(cameras.length);
}

async function fillOrder(page: Page, e: Entered, time: (at: number) => string) {
  const { order } = e;
  await pickCameras(page, e.cameras);
  await main(page).getByLabel("Формат").selectOption(order.format.id);
  for (let i = 1; i < e.periods.length; i++) await main(page).getByRole("button", { name: "Добавить период" }).click();
  for (const [i, [from, to]] of e.periods.entries()) {
    await enterTime(main(page).getByLabel("Начало", { exact: true }).nth(i), time(from));
    if (order.format.kind === "video")
      await enterTime(main(page).getByLabel("Конец", { exact: true }).nth(i), time(to));
  }
  if (order.single !== null) {
    const one = main(page).getByRole("switch", { name: "Один файл" });
    if (((await one.getAttribute("aria-checked")) === "true") !== order.single) await one.click();
  }
  await main(page).getByLabel("Имя файла").fill(e.name);
  if (e.password) await main(page).getByLabel("Пароль", { exact: true }).fill(e.password);
  await main(page).getByLabel("Комментарий", { exact: true }).fill(e.comment);

  if (coded(order)) {
    await tab(page, /^Качество/).click();
    await main(page)
      .getByLabel("Видеокодек")
      .selectOption({ label: CODECS[order.codec] ?? order.codec });
  }
  for (const { field, enter: text } of order.fields) {
    await tab(page, field.tab).click();
    await enter(page, field, text);
    expect(await shown(page, field), `«${field.label}» показывает введённое`).toBe(text);
  }
  if (e.detectors.length) {
    await tab(page, /^Выделение/).click();
    await main(page).getByRole("button", { name: "Выбрать детекторы" }).click();
    for (const d of e.detectors) await page.getByRole("checkbox", { name: d.name, exact: true }).check();
    await page.keyboard.press("Escape");
    await expect(main(page).getByRole("button", { name: `Выбрано: ${String(e.detectors.length)}` })).toBeVisible();
  }
  if (titled(order)) await tab(page, /^Титры/).click();
  for (const [i, value] of overlays(order).entries())
    await main(page).getByLabel("Способ наложения").nth(i).selectOption({ label: OVERLAY[value] });
}
const titled = (order: Order) => order.fields.some((f) => f.field.at.startsWith("titles."));
/** У заказа есть список кодеков: он стоит рядом с частотой кадров */
const coded = (order: Order) => order.fields.some((f) => f.field.at === "quality.fpsDivisor");
/** Списки «Способ наложения», которые можно менять: у титров и у титров событий */
const overlays = (order: Order) =>
  titled(order) && order.format.kind === "video" && order.format.softTitles
    ? [
        order.overlay,
        ...(order.fields.some((f) => f.field.at === "titles.eventSource.on" && f.saved === true)
          ? [order.eventOverlay]
          : []),
      ]
    : [];

/** Форма показывает те же значения, что вводили */
async function expectForm(page: Page, e: Entered, time: (at: number) => string) {
  const { order } = e;
  await expect(main(page).getByLabel("Формат")).toHaveValue(order.print ? "pdf" : order.format.id);
  await expect(main(page).locator(".exp-cam-name")).toHaveText(e.cameras.map((c) => c.name));
  for (const [i, [from, to]] of e.periods.entries()) {
    await expect(main(page).getByLabel("Начало", { exact: true }).nth(i)).toHaveValue(time(from));
    if (order.format.kind === "video")
      await expect(main(page).getByLabel("Конец", { exact: true }).nth(i)).toHaveValue(time(to));
  }
  if (order.single !== null)
    await expect(main(page).getByRole("switch", { name: "Один файл" })).toHaveAttribute(
      "aria-checked",
      String(order.single),
    );
  await expect(main(page).getByLabel("Имя файла")).toHaveValue(e.name);
  await expect(main(page).getByLabel("Комментарий", { exact: true })).toHaveValue(e.comment);
  if (e.password)
    await expect(
      main(page).getByLabel("Пароль", { exact: true }),
      "пароля прежнего заказа консоль не знает",
    ).toHaveValue("");
  const wrong: string[] = [];
  const same = (name: string, got: string, want: string) =>
    got !== want && wrong.push(`${name}: ${got}, а было ${want}`);
  const bare = wanted(e, REF.now)["titles"] === null;
  for (const { field, enter: text } of order.fields) {
    await tab(page, field.tab).click();
    same(`«${field.label}»`, await shown(page, field), text);
  }
  if (titled(order)) await tab(page, /^Титры/).click();
  if (!bare)
    for (const [i, value] of overlays(order).entries())
      same(
        "«Способ наложения»",
        await main(page).getByLabel("Способ наложения").nth(i).locator("option:checked").innerText(),
        OVERLAY[value],
      );
  if (coded(order)) {
    await tab(page, /^Качество/).click();
    const codec = await main(page).getByLabel("Видеокодек").locator("option:checked").innerText();
    same("«Видеокодек»", codec, CODECS[order.codec] ?? order.codec);
  }
  return wrong;
}
const REF: { now: Reference } = { now: {} as Reference };

type Span = readonly [from: number, to: number];
const HALF_HOUR = 1_800_000;
const long = ([from, to]: Span) => to - from > HALF_HOUR + 60_000;
/** Камера с записью — лучше со звуком — и вторая, у которой есть запись за те же полчаса */
async function subjects(api: Api) {
  const all = await api.units("implements=vms.camera/1&limit=200");
  const sounds = (c: Unit) => typeof c.properties["audioDeviceId"] === "string";
  const once = all
    .filter((c) => c.status?.link !== "offline" && all.filter((x) => x.name === c.name).length === 1)
    .sort((a, b) => Number(sounds(b)) - Number(sounds(a)))
    .slice(0, 40);
  const now = Date.now();
  // Сервер отдаёт запись целиком, и та, что задела край, начинается раньше. Дальше суток назад не смотрим: столько на
  // «Просмотре» показывает «Сутки»; час — запас на сам прогон
  const edge = now - 23 * 3_600_000;
  const query = `from=${new Date(edge).toISOString()}&to=${new Date(now).toISOString()}&limit=1000`;
  const read = await Promise.all(
    once.map(async (camera) => ({
      camera,
      spans: (await api.all<{ start: string; end: string }>(`/units/${camera.uid}/timeline?${query}`))
        .map((s): Span => [Math.max(Date.parse(s.start), edge), Math.min(Date.parse(s.end), now)])
        .filter(long),
    })),
  );
  // Записи есть не у каждой камеры
  const [one, ...others] = read.filter((x) => x.spans.length > 0);
  api.absent(!one, "за сутки ни у одной камеры на связи нет получаса записи");
  if (!one) throw new Error("нет записи");
  const both = others
    .filter((x) => x.camera.domainId === one.camera.domainId)
    .flatMap(({ camera, spans }) =>
      one.spans.flatMap(([from, to]) =>
        spans.map(([f, t]) => ({ camera, span: [Math.max(from, f), Math.min(to, t)] as Span })),
      ),
    )
    .find((x) => long(x.span));
  const detectors = await api.units(`parentId=${one.camera.uid}&implements=vms.detector/1`);
  return {
    first: one.camera,
    second: both?.camera,
    // Секунда ровная: в поле нет долей
    from: Math.ceil(((both?.span ?? one.spans[0])?.[0] ?? 0) / 1000) * 1000 + 1000,
    detectors: detectors.filter((d) => detectors.filter((x) => x.name === d.name).length === 1),
    sound: sounds(one.camera),
  };
}
/** Дождаться конца задания: идущее видео человек отменяет, кадр готов сразу */
async function finish(page: Page, api: Api, id: string) {
  const again = main(page).getByRole("button", { name: "Ещё раз с этими настройками" });
  const cancel = main(page).getByRole("button", { name: "Отменить", exact: true });
  await expect(cancel.or(again)).toBeVisible();
  // Короткое задание может кончиться раньше щелчка
  if ((await api.get<Job>(`/exports/${id}`)).request["mode"] === "video")
    await cancel.click({ timeout: wait(2_000) }).catch(() => undefined);
  await expect
    .poll(async () => (await api.get<Job>(`/exports/${id}`)).state, { timeout: wait(20_000) })
    .toMatch(/^(cancelled|done)$/);
  await expect(again).toBeVisible();
}
const jobsOf = (api: Api) => api.all<Job>("/exports?mine=true&limit=50");
async function cleanJobs(api: Api) {
  await api.removeNew(
    "задания экспорта",
    () => jobsOf(api),
    (x) => x.id,
    (x) => JSON.stringify(x.request["name"] ?? "").includes(api.tag),
    async (fresh) => {
      // Идущее задание сервер отменяет сам
      for (const { id } of fresh) await api.send("DELETE", `/exports/${id}`);
    },
  );
}
async function start(api: Api) {
  await api.need("createExport", "listExports", "cancelExport", "deleteExport", "getUnitTimeline");
  REF.now = await api.get<Reference>("/exports/reference");
  await cleanJobs(api);
  const { timezone } = await api.get<{ timezone?: string }>("/me");
  const found = await subjects(api);
  const { first, second, sound } = found;
  if (strict)
    expect({ sound, pair: !!second }, "на наборе demo есть звук и вторая камера").toEqual({ sound: true, pair: true });
  if (await api.can("getExportGrant")) {
    const ids = [first, ...(second ? [second] : [])].map((c) => c.uid).join(",");
    const grant = await api.get<{ allowed: boolean; supervisorRequired?: boolean; privacyForced?: boolean }>(
      `/me/export?ids=${ids}`,
    );
    api.absent(!grant.allowed, "у пользователя нет права на экспорт");
    api.absent(grant.supervisorRequired === true, "экспорт подтверждает второй пользователь: его пароля у цели нет");
    api.absent(grant.privacyForced === true, "маскирование включают права: в форме его нет");
  }
  const features = new Set((await api.reference()).capabilities.features);
  const has = (f: string) => features.has(f);
  const orders = ordersOf(REF.now, { has, sound, pair: !!second });
  return { ref: REF.now, time: clock(timezone), has, orders, ...found };
}

test.describe("заказ экспорта", () => {
  test.skip(!night, "ночной сценарий: GOALS_FIELDS=1 (test-map.yml)");
  test("в таблице — каждое поле заказа и каждое значение справочника", async ({ api }) => {
    test.skip(foreign, "сверка с контрактом этого репозитория — на своём стенде");
    const ref = await api.get<Reference>("/exports/reference");
    const orders = ordersOf(ref, ALL);
    expect(FORMATS.toSorted(), "форматы").toEqual(ref.formats.map((f) => f.id).toSorted());
    for (const f of ref.formats)
      expect(new Set(orders.filter((o) => o.format === f).map((o) => o.codec)), `кодеки ${f.id}`).toEqual(
        new Set(f.codecs),
      );
    for (const field of fieldsOf(ref)) {
      const used = new Set(orders.flatMap((o) => o.fields.filter((x) => x.field.at === field.at).map((x) => x.enter)));
      expect(used, `«${field.label}»: дошла очередь до каждого значения`).toEqual(
        new Set(field.values.map(([text]) => text)),
      );
    }
    const mine = new Set([
      ...fieldsOf(ref).map((f) => f.at.split("=")[0] ?? ""),
      ...["mode", "format", "cameras.uid", "periods.from", "periods.to", "at", "name", "comment", "password"],
      ...["singleFile", "quality.codec", "highlight.detectorIds", "titles.overlay", "titles.eventSource.overlay"],
      ...Object.keys(NOT_HERE),
    ]);
    const leaves = (s: Schema & { $ref?: string; allOf?: { $ref?: string }[] }, at: string): string[] => {
      const name = (s.$ref ?? s.allOf?.[0]?.$ref ?? (s.items as { $ref?: string } | undefined)?.$ref)
        ?.split("/")
        .at(-1);
      const inner = (name ? contract(name) : s).properties;
      return inner && at !== "titles.font" && at !== "cameras.area"
        ? Object.entries(inner).flatMap(([key, x]) => leaves(x, at ? `${at}.${key}` : key))
        : [at];
    };
    const missing = leaves(contract("ExportCreate"), "").filter((at) => !mine.has(at));
    expect(missing, "полей заказа нет в таблице сценария").toEqual([]);
  });

  for (const id of FORMATS)
    test(`${id.toUpperCase()}: заказ с каждым полем, «Ещё раз с этими настройками»`, async ({ page, api, stand }) => {
      test.setTimeout(wait(120_000));
      const { ref, time, has, orders: all, first, second, detectors, from } = await start(api);
      const orders = all.filter((o) => o.format.id === id);
      api.absent(!orders.length, `сервер не выгружает ${id}`);
      if (strict) expect(detectors.length, "у камеры есть детекторы").toBeGreaterThan(2);
      let asked: Tree = {};
      page.on("request", (r) => {
        if (new URL(r.url()).pathname === "/exports/check") asked = r.postDataJSON() as Tree;
      });
      await openConsole(page, stand.url);
      await openExport(page);
      for (const [i, order] of orders.entries()) {
        const minute = (n: number) => from + n * 60_000;
        const entered: Entered = {
          order,
          cameras: order.cameras === 2 && second ? [first, second] : [first],
          periods: Array.from({ length: order.periods }, (_, n) => [
            minute(n * 7 + i) + 11_000,
            minute(n * 7 + i + 5) + 42_000,
          ]),
          detectors: has("exportTracks")
            ? ([[0, 1], [1, 3], [0, 0], [-1]].map((x) => detectors.slice(...x))[i] ?? [])
            : [],
          name: api.mark("заказ"),
          comment: `Комментарий ${String(i + 1)}: «кавычки», 50 %`,
          password: has("exportPassword") ? `Пароль-${String(i + 1)}` : "",
        };
        const what = `${id}, заказ ${String(i + 1)}`;
        await fillOrder(page, entered, time);
        const posted = page.waitForRequest((r) => r.method() === "POST" && new URL(r.url()).pathname === "/exports");
        await expect(send(page, order.print)).toBeEnabled();
        await send(page, order.print).click();
        const request = await posted;
        const body = request.postDataJSON() as Tree;
        const answer = await request.response();
        expect(answer?.status(), `${what}: сервер принял заказ — ${(await answer?.text()) ?? ""}`).toBe(202);
        const { id: job } = (await answer?.json()) as Job;
        const want = wanted(entered, ref);
        const saved = await api.get<Job>(`/exports/${job}`);
        expect(diff(want, whole(saved.request, ref)), `${what}: задание на сервере — как ввели`).toEqual([]);
        expect(body["password"] ?? "", `${what}: пароль ушёл`).toBe(entered.password);
        if (entered.password) expect(JSON.stringify(saved), "пароля сервер не отдаёт").not.toContain(entered.password);

        await expect(page.getByRole("heading", { level: 1 })).toContainText(order.print ? "PDF" : id.toUpperCase());
        await finish(page, api, job);
        asked = {};
        await main(page).getByRole("button", { name: "Ещё раз с этими настройками" }).click();
        const wrong = await expectForm(page, entered, time);
        const untitled = has("exportTitles") && want["titles"] === null && "titles · Ещё раз" in KNOWN;
        if (untitled) {
          expect(wrong, `${what}: «Ещё раз» верно или ошибается иначе — проверьте KNOWN`).toEqual([
            "«Дата и время»: on, а было off",
          ]);
          known("titles · Ещё раз");
        } else expect(wrong, `${what}: «Ещё раз» — та же форма`).toEqual([]);
        // Известная ошибка — только в титрах: остальное повтор шлёт как было
        const same = (x: Tree) => (untitled ? omit(x, "titles") : x);
        if (await api.can("checkExport"))
          await expect
            .poll(() => diff(same(want), same(whole(asked, ref))), { message: `${what}: «Ещё раз» — тот же заказ` })
            .toEqual([]);
        await main(page).getByRole("button", { name: "Отмена", exact: true }).click();
        await expect(main(page).locator(".exp-cam")).toHaveCount(0);
        await tab(page, /^Основное/).click();
      }
    });

  test("число вне предела: ошибка у поля или то же число в заказе", async ({ page, api, stand }) => {
    test.setTimeout(wait(60_000));
    await api.need("checkExport");
    const { ref, time, has, sound, first, from } = await start(api);
    let asked: Tree = {};
    page.on("request", (r) => {
      if (new URL(r.url()).pathname === "/exports/check") asked = r.postDataJSON() as Tree;
    });
    await openConsole(page, stand.url);
    await openExport(page);
    await pickCameras(page, [first]);
    if (has("exportPassword"))
      await main(page)
        .getByLabel(/^Пароль/)
        .fill("Пароль-1");
    await enterTime(main(page).getByLabel("Начало", { exact: true }), time(from));
    await enterTime(main(page).getByLabel("Конец", { exact: true }), time(from + 300_000));
    await expect(send(page)).toBeEnabled();
    const refused = async () => (await main(page).locator(".exp-err").count()) > 0 && !(await send(page).isEnabled());
    const cases: [at: string, values: string[]][] = [
      ["special.maxFileMb", ["4001", "0", "10.5"]],
      ["quality.speed", ["0.5", "0"]],
      ["quality.maxFps", ["0.4", "12.6"]],
      ["titles.backgroundAlpha", ["33.5", "100", "0", "150"]],
    ];
    const table = fieldsOf(ref);
    for (const [at, values] of cases) {
      const f = table.find((x) => x.at === at);
      if (!f) throw new Error(`в таблице нет ${at}`);
      if (!usable(f, { has, sound, pair: false })) continue;
      await tab(page, f.tab).click();
      const was = await shown(page, f);
      const sent = () => {
        const [part = "", key = ""] = at.split(".");
        return obj(whole(asked, ref)[part])[key];
      };
      // Не число и меньше нуля — прежнее значение, сразу
      for (const text of ["abc", "-1", ""]) {
        await enter(page, f, text);
        expect(await shown(page, f), `«${f.label}»: «${text}» — вернулось прежнее`).toBe(was);
      }
      for (const text of values) {
        // Прежняя ошибка стоит на экране, пока сервер не ответит о новом заказе: каждое число — после годного
        await enter(page, f, was);
        await expect.poll(sent, { message: `«${f.label}»: прежнее значение ушло` }).toBe(Number(was));
        await expect(main(page).locator(".exp-err")).toHaveCount(0);
        await expect(send(page), `«${f.label}»: прежнее значение годится`).toBeEnabled();
        if (text === "150") await enter(page, f, "100");
        await enter(page, f, text);
        const honest = async () => (await refused()) || Number(await shown(page, f)) === sent();
        const name = `${at}=${text}`;
        if (name in KNOWN) {
          // Заказ проверяют через 250 мс после правки
          await page.waitForTimeout(wait(700));
          expect(await honest(), `${name} — в KNOWN, а консоль работает верно: снимите строку`).toBe(false);
          expect(sent(), `${name}: в заказе не то число, что записано в KNOWN`).toBe(SENT[name as keyof typeof KNOWN]);
          known(name as keyof typeof KNOWN);
        } else await expect.poll(honest, { message: `«${f.label}» = «${text}»: ошибка или то же число` }).toBe(true);
      }
      await enter(page, f, was);
      await expect(send(page), `«${f.label}»: прежнее значение снова годится`).toBeEnabled();
    }
  });

  test("отменённый заказ: «Повторить неудачные» — тот же заказ", async ({ page, api, stand }) => {
    test.setTimeout(wait(60_000));
    await api.need("retryExport");
    const { ref, time, has, orders, first, second, detectors, from } = await start(api);
    const order = orders.find((o) => o.format.kind === "video");
    api.absent(!order, "сервер не выгружает видео");
    if (!order) return;
    const entered: Entered = {
      order,
      cameras: order.cameras === 2 && second ? [first, second] : [first],
      periods: [[from, from + 1_500_000]],
      detectors: has("exportTracks") ? detectors.slice(0, 1) : [],
      name: api.mark("заказ"),
      comment: "Повторить как есть",
      password: has("exportPassword") ? "Пароль-1" : "",
    };
    await openConsole(page, stand.url);
    await openExport(page);
    await fillOrder(page, entered, time);
    await expect(send(page)).toBeEnabled();
    await send(page).click();
    await main(page).getByRole("button", { name: "Отменить", exact: true }).click();
    await expect(main(page).getByText("Отменено", { exact: true })).toBeVisible();
    const [job] = (await jobsOf(api)).filter((x) => x.request["name"] === entered.name);
    if (!job) throw new Error("заказа нет на сервере");
    const retried = page.waitForRequest((r) => r.url().endsWith(`/exports/${job.id}/retry-failed`));
    await main(page).getByRole("button", { name: "Повторить неудачные" }).click();
    // Пароля сервер не хранит: консоль должна спросить его снова. Пока она этого не делает — KNOWN
    const body = (await retried).postDataJSON() as Tree | null;
    expect(body?.["password"], "повтор с паролем — ошибку исправили: снимите строку в KNOWN").toBeUndefined();
    if (entered.password) known("password · Повторить неудачные");
    const again = async () => (await jobsOf(api)).find((x) => x.retryOf === job.id);
    await expect.poll(again, { message: "на сервере новое задание" }).toBeTruthy();
    expect(diff(wanted(entered, ref), whole((await again())?.request ?? {}, ref)), "заказ тот же").toEqual([]);
    await expect(main(page).getByText("повтор неудачных")).toBeVisible();
  });

  test("из закладки камеры: отрезок, комментарий и сама закладка", async ({ page, api, stand }) => {
    test.setTimeout(wait(60_000));
    test.skip(foreign, "закладку по контракту удалить нельзя: на чужом сервере она осталась бы навсегда");
    await api.need("createUnitBookmark", "listUnitBookmarks");
    const { ref, first, from } = await start(api);
    const iso = (at: number) => new Date(at).toISOString();
    const at = from + 600_000;
    const pad = ref.limits.bookmarkPadSec * 1000;
    const marks = [
      { note: api.mark("Момент"), type: "moment", occurred: iso(at), period: [at - pad, at + pad] },
      { note: api.mark("Отрезок"), type: "span", occurred: iso(at), to: iso(at + 77_000), period: [at, at + 77_000] },
    ];
    let asked: Tree = {};
    page.on("request", (r) => {
      if (new URL(r.url()).pathname === "/exports/check") asked = r.postDataJSON() as Tree;
    });
    await openConsole(page, stand.url);
    for (const { period, ...mark } of marks) {
      const { id } = await api.send<{ id: string }>("POST", `/units/${first.uid}/bookmarks`, mark);
      await page.goto(`${stand.url}/#node=${first.uid}&tab=live`);
      await page.reload();
      await main(page).getByRole("button", { name: "Сутки", exact: true }).click();
      await tab(page, /^Отметки/).click();
      await main(page)
        .getByRole("listitem")
        .filter({ hasText: mark.note })
        .getByRole("button", { name: "Экспорт", exact: true })
        .click();
      await expect(main(page).getByLabel("Комментарий", { exact: true })).toHaveValue(mark.note);
      const name = api.mark("закладка");
      await main(page).getByLabel("Имя файла").fill(name);
      await expect(send(page)).toBeEnabled();
      await send(page).click();
      const mine = async () => (await jobsOf(api)).find((x) => x.request["name"] === name);
      const saved = async () => (await mine())?.request ?? {};
      await expect.poll(saved, { message: `«${mark.note}»: заказ на сервере` }).toMatchObject({
        mode: "video",
        cameras: [{ uid: first.uid }],
        bookmarkId: id,
        comment: mark.note,
      });
      const want = whole(await saved(), ref);
      expect(want["periods"], `«${mark.note}»: отрезок закладки`).toEqual([period]);
      await finish(page, api, (await mine())?.id ?? "");
      asked = {};
      await main(page).getByRole("button", { name: "Ещё раз с этими настройками" }).click();
      await expect
        .poll(() => diff(want, whole(asked, ref)), { message: `«${mark.note}»: «Ещё раз» — из той же закладки` })
        .toEqual([]);
    }
  });

  test("с «Просмотра» камеры: живой кадр и область кадра", async ({ page, api, stand }) => {
    test.setTimeout(wait(60_000));
    await api.need("checkExport");
    const { ref, has, first } = await start(api);
    api.absent(!has("exportLiveFrame") || !has("exportArea"), "сервер не выгружает живой кадр и область");
    let asked: Tree = {};
    page.on("request", (r) => {
      if (new URL(r.url()).pathname === "/exports/check") asked = r.postDataJSON() as Tree;
    });
    await openConsole(page, stand.url);
    for (const area of [null, { x: 0.25, y: 0.2, w: 0.5, h: 0.4 }]) {
      await page.goto(`${stand.url}/#node=${first.uid}&tab=live`);
      await page.reload();
      if (area) {
        await main(page).getByRole("button", { name: "Область", exact: true }).click();
        const frame = await page.locator(".exp-crop-ov").boundingBox();
        if (!frame) throw new Error("кадра нет");
        const at = (x: number, y: number) => [frame.x + frame.width * x, frame.y + frame.height * y] as const;
        await page.mouse.move(...at(area.x, area.y));
        await page.mouse.down();
        await page.mouse.move(...at(area.x + area.w, area.y + area.h), { steps: 4 });
        await page.mouse.up();
        await main(page).getByRole("button", { name: "Экспортировать область" }).click();
        await expect(main(page).getByText("Область кадра выделена")).toBeVisible();
      } else await main(page).getByRole("button", { name: "Кадр", exact: true }).click();
      const name = api.mark("кадр");
      await main(page).getByLabel("Имя файла").fill(name);
      if (has("exportPassword"))
        await main(page)
          .getByLabel(/^Пароль/)
          .fill("Пароль-1");
      await expect(send(page)).toBeEnabled();
      await send(page).click();
      const mine = async () => (await jobsOf(api)).find((x) => x.request["name"] === name);
      await expect.poll(mine, { message: "задание на сервере" }).toBeTruthy();
      const job = await mine();
      const want = whole(job?.request ?? {}, ref);
      expect(want).toMatchObject({ mode: "frame", source: "live", cameras: [{ uid: first.uid }] });
      const got = (list(want["cameras"])[0] as { area?: Record<string, number> }).area;
      if (area)
        for (const [side, x] of Object.entries(area))
          expect(Math.abs((got?.[side] ?? -1) - x), `область: ${side}`).toBeLessThan(0.02);
      else expect(got, "весь кадр").toBeUndefined();
      await finish(page, api, job?.id ?? "");
      asked = {};
      await main(page).getByRole("button", { name: "Ещё раз с этими настройками" }).click();
      await expect.poll(() => diff(want, whole(asked, ref)), { message: "«Ещё раз» — тот же заказ" }).toEqual([]);
    }
  });
});
