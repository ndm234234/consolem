import { readFileSync } from "node:fs";
import path from "node:path";
import type { Locator, Page, Request } from "@playwright/test";
import {
  Api,
  expect,
  foreign,
  type Kind,
  may,
  openConsole,
  skipCountdown,
  strict,
  test,
  type Unit,
  wait,
} from "./goal.ts";

// Ц-4, часть 3 (docs/tests-reorg.md, раздел 10): объект каждого вида создают и удаляют из консоли. Виды — с сервера цели:
// все, у кого есть и create, и delete. Путь создания у видов разный (мастер устройств, мастер хранилища, окно по схеме…),
// его знает PATHS; удаляют все одинаково, из меню карточки. Проверки:
//   - сервер создал то, что ввёл человек: вид, имя, место; лишнего не создал;
//   - после перезагрузки карточка объекта открывается и называет его;
//   - после удаления объекта и его содержимого на сервере нет, а всё остальное — каким было.
// Родителя для вложенных видов (камера для детектора, хранилище для тома) сценарий заводит сам, по контракту: чужие
// объекты он не трогает. Адреса — из сети для примеров (192.0.2.0/24, RFC 5737): на настоящем сервере по ним никого нет.
// Том — 1 ГБ в своей папке, раздел диска сценарий не берёт никогда; удаляют его вместе с файлами.
// Идёт ночью («Карта тестов», GOALS_FIELDS=1), как fields.spec.ts.

const RUN = process.env["GOALS_FIELDS"] ?? "";
const PARTS = Number(process.env["GOALS_PARTS"] ?? 4);
/** Разобрать один вид: GOALS_KIND=volume (через запятую — несколько), GOALS_DEBUG=папка — снимок при ошибке. */
const ONLY = process.env["GOALS_KIND"]?.split(",") ?? null;

/** Ошибки консоли, которые сценарий уже нашёл: вид → начало текста ошибки и что не так. Вид должен падать именно так;
 * прошёл — ошибку исправили, строку снимите. */
const KNOWN: Record<string, { fails: string; why: string }> = {};

interface KindFull extends Omit<Kind, "createParents" | "schema"> {
  /** null — объект без родителя, в домене */
  createParents?: (string | null)[];
  origin?: { plugin?: string };
  "x-ui-category"?: { group?: string; view?: string }[];
  "x-archive"?: { address?: string; serverWide?: boolean };
  deleteOptions?: { properties?: Record<string, unknown> };
  schema?: {
    required?: string[];
    properties?: Record<string, { readOnly?: boolean; default?: unknown; enum?: unknown[]; type?: string | string[] }>;
  };
}
/** Что должно получиться на сервере. */
interface Expected {
  /** Нет — имя даёт консоль или сервер */
  name?: unknown;
  parentId?: string | null;
  properties?: Record<string, unknown>;
  /** Свойства вложенного объекта: том хранилища */
  inside?: Record<string, unknown>;
}
/** На этом сервере виду негде работать. */
class Missing extends Error {}
interface Child {
  kind: string;
  properties: Record<string, unknown>;
}
interface Ctx {
  page: Page;
  api: Api;
  kind: KindFull;
  kinds: KindFull[];
  /** Имя с меткой цели: его вводит человек */
  name: string;
  /** Домен и сервер, где работает цель */
  domain: Unit;
  server: Unit;
  /** Свой родитель этого вида, заведённый по контракту */
  parent: (kind: string, properties?: Record<string, unknown>, children?: Child[]) => Promise<Unit>;
  open: (uid: string, more?: string) => Promise<void>;
}
interface Path {
  /** Как это называется в отчёте */
  how: string;
  fits: (k: KindFull) => boolean;
  make: (c: Ctx) => Promise<Expected>;
  /** Вид вложенных объектов, которые по контракту переживают родителя: камеры регистратора остаются без него */
  leaves?: string;
}

const RU = JSON.parse(readFileSync(path.join(import.meta.dirname, "../../lang/ru.json"), "utf8")) as Record<
  string,
  unknown
>;
/** Как консоль называет вид: своё слово словаря или подпись вида. */
function called(k: KindFull, ...keys: string[]): string {
  const word = keys.map((key) => RU[key]).find((x) => typeof x === "string");
  if (typeof word === "string") return word;
  return (typeof k.label === "string" ? k.label : k.label.text) ?? k.kind;
}
const isOf = (k: KindFull, profile: string) => k.implements?.includes(profile) === true;
/** Поле, которое сервер принимает: есть в схеме вида и не только для чтения */
const settable = (k: KindFull, field: string) => {
  const p = k.schema?.properties?.[field];
  return !!p && !p.readOnly;
};
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const main = (page: Page) => page.getByRole("main");
const dialog = (page: Page) => page.getByRole("dialog").last();
const press = (at: Page | Locator, name: string | RegExp) =>
  at.getByRole("button", typeof name === "string" ? { name, exact: true } : { name }).click();

/** Обязательные поля формы по схеме: нажать «Создать», заполнить то, что форма отметила, и нажать снова. */
async function submit(page: Page, button: string, tag: string) {
  const box = dialog(page);
  for (let round = 0; ; round++) {
    await press(box, button);
    const bad = box.locator("[aria-invalid=true]");
    await expect
      .poll(async () => (await box.count()) === 0 || (await bad.count()) > 0, {
        message: `окно закрылось или назвало поле (${button})`,
        timeout: wait(8_000),
      })
      .toBe(true);
    if ((await box.count()) === 0) return;
    // Поле заполнили — отметка с него снята, и счёт по списку сбился бы: дальше поле ищут по его id
    const left = await bad.evaluateAll((all) => all.map((e) => (e as { id: string }).id));
    if (round === 3) throw new Error(`форма не принимает поля: ${(await box.innerText()).slice(0, 300)}`);
    for (const id of left) {
      const field = box.locator(`[id="${id}"]`);
      const tagName = await field.evaluate((e) => (e as { tagName: string }).tagName);
      if (tagName === "SELECT") {
        const values = await field
          .locator("option:not([disabled])")
          .evaluateAll((all) => all.map((o) => (o as unknown as { value: string }).value).filter(Boolean));
        await field.selectOption(values[0] ?? "");
      } else await field.fill((await field.getAttribute("type")) === "number" ? "1" : `g${tag}`);
    }
  }
}

/** Окно по схеме вида (AddForm): вид, имя, обязательные поля. */
async function bySchema(c: Ctx, chooser: "Вид" | "Модуль"): Promise<Expected> {
  const box = dialog(c.page);
  await box.getByLabel(chooser, { exact: true }).selectOption(c.kind.kind);
  await box.getByLabel("Имя", { exact: true }).fill(c.name);
  await submit(c.page, "Создать", c.api.tag);
  return { name: c.name };
}

/** Мастер устройств: «По адресу» → план → «Добавить». */
async function device(c: Ctx, fill: (box: Locator) => Promise<void>) {
  await c.open(c.domain.uid);
  await press(main(c.page), "Добавить устройства");
  const box = dialog(c.page);
  await box.getByRole("tab", { name: "По адресу" }).click();
  // Сервер в домене один — вместо списка его имя
  const server = box.getByLabel("Сервер:", { exact: true });
  await expect(server.or(box.locator(".plan-srv-one")).first()).toBeVisible({ timeout: wait(10_000) });
  if (await server.count()) await server.selectOption(c.server.uid);
  await fill(box);
  // На чужом сервере камера не пишет: хранилище, которое предлагает мастер, — не наше. На своём — запись по движению, как
  // предложил мастер: с камерой появятся и уйдут детектор и правило
  const archive = box.getByLabel("Архив", { exact: true });
  if (foreign && (await archive.count())) {
    await archive.fill("Не задано");
    await archive.press("Enter");
    await expect(archive).toHaveValue("Не задано");
  }
  await press(box, "В план");
  await press(c.page, "Далее");
  await press(c.page, /^Добавить 1 устройство/);
  // Вопрос о предупреждениях плана: у камеры без записи и пароля он есть
  const ask = c.page.getByRole("button", { name: "Добавить 1", exact: true });
  const added = c.page.getByText("Добавлено устройств: 1").first();
  await expect(ask.or(added).first()).toBeVisible({ timeout: wait(10_000) });
  if (await ask.isVisible()) await ask.click();
  await expect(added).toBeVisible({ timeout: wait(15_000) });
}

/** Окно «Объект мастера»: вид карточкой → «Далее» → имя → «Добавить». */
async function byWizard(c: Ctx, label: string): Promise<Expected> {
  const box = dialog(c.page);
  await box
    .getByRole("button", { name: new RegExp(`^${escape(label)}`) })
    .first()
    .click();
  await press(box, "Далее");
  await box.getByLabel("Имя", { exact: true }).fill(c.name);
  // Службу ставят на сервер: поле «Сервер» есть только у неё
  const server = box.getByLabel("Сервер", { exact: true });
  if (await server.count()) await server.selectOption(c.server.uid);
  // Внешний распознаватель: по умолчанию — порт этого же сервера, а он там может быть занят
  const address = box.getByLabel("Адрес", { exact: true });
  if (await address.count()) await address.fill("192.0.2.30");
  await submit(c.page, "Добавить", c.api.tag);
  return { name: c.name };
}

/** Список с поиском, который берёт и своё значение. Tab — чтобы поле его приняло. */
async function choose(field: Locator, value: string) {
  await field.fill(value);
  await field.press("Tab");
}

/** Место тома: своя папка на диске и 1 ГБ, папка NAS или бакет. Папку, которую предлагает консоль, сценарий не берёт: в
 * ней могут лежать чужие записи, а удаляет он хранилище вместе с файлами. */
async function volumePlace(c: Ctx, box: Locator): Promise<Record<string, unknown>> {
  const field = (label: string) => box.getByLabel(label, { exact: true });
  const [disk, nas, bucket] = [field("Диск"), field("Путь к папке"), field("Бакет")];
  // Диски приходят от сервера позже окна
  await expect(disk.or(nas).or(bucket).first()).toBeVisible({ timeout: wait(10_000) });
  let place: Record<string, unknown>;
  if (await disk.count()) {
    await expect(disk).toHaveValue(/./, { timeout: wait(10_000) });
    // Консоль предлагает и диск, который целиком занят записями прежнего хранилища: тома на нём не создать
    const free: string[] = [];
    for (const d of await freeDisks(c.server, c.api))
      if (await disk.locator(`option[value=${JSON.stringify(d)}]:enabled`).count()) free.push(d);
    const offered = await disk.inputValue();
    const on = free.includes(offered) ? offered : (free[0] ?? offered);
    if (on !== offered) await disk.selectOption(on);
    if (await field("Размещение").count()) {
      await field("Размещение").selectOption("file");
      await expect(field("Размещение")).toHaveValue("file");
    }
    place = { disk: on, dir: `${on}\\AxxonGoals\\${c.api.tag}` };
    await field("Папка на диске").fill(String(place["dir"]));
  } else if (await nas.count()) {
    place = { disk: `\\\\192.0.2.10\\${c.api.tag}` };
    await field("Пользователь").fill("goal");
    await field("Пароль").fill("goal");
    await nas.fill(String(place["disk"]));
    await nas.press("Tab");
  } else {
    place = { bucket: `goal-${c.api.tag}`, endpoint: "https://192.0.2.10" };
    await bucket.fill(String(place["bucket"]));
    await field("Endpoint").fill(String(place["endpoint"]));
  }
  await box.getByLabel("Единица размера").selectOption({ label: "ГБ" });
  await box.getByRole("spinbutton", { name: /^(Размер|Размер файла|Объём)$/ }).fill("1");
  return { ...place, sizeBytes: GB };
}

const under = (kind: string) => (k: KindFull) => (k.createParents ?? []).includes(kind);
const atRoot = (k: KindFull) => (k.createParents ?? []).some((p) => p === null);
const inGroup = (k: KindFull, group: string) => k["x-ui-category"]?.some((x) => x.group === group) === true;

const GB = 1024 ** 3;
/** Своя камера-родитель: без записи, по адресу из сети для примеров. */
const CAMERA = { vendor: "Hikvision", model: "DS-2CD2143G2", ip: "192.0.2.9", recordMode: "none" };

/** Меню «Ещё» карточки → пункт. */
async function fromMenu(page: Page, item: string | RegExp) {
  await main(page).getByRole("button", { name: "Ещё", exact: true }).first().click();
  await page
    .getByRole("menuitem", typeof item === "string" ? { name: item, exact: true } : { name: item })
    .first()
    .click();
}
/** Кнопка «Добавить другое» домена или сервера → пункт. */
async function another(page: Page, item: string) {
  await main(page).getByRole("button", { name: "Добавить другое", exact: true }).click();
  await page.getByRole("menuitem", { name: item, exact: true }).click();
}
/** Правки карточки: «Показать план» → «Применить». */
async function apply(page: Page) {
  await page
    .getByRole("button", { name: /^Показать план \([1-9]/ })
    .first()
    .click();
  await press(dialog(page), /^Применить \([1-9]/);
  await expect(page.getByText(/^Применено: /)).toBeVisible({ timeout: wait(15_000) });
}

/** Пути создания: вид берёт первый, который подходит. */
const PATHS: Path[] = [
  {
    how: "«Домен» на карточке домена",
    fits: (k) => isOf(k, "core.domain/1"),
    make: async (c) => {
      await c.open(c.domain.uid);
      await press(main(c.page), "Домен");
      return { parentId: null };
    },
  },
  {
    how: "«Папка» на карточке домена",
    fits: (k) => isOf(k, "core.folder/1"),
    make: async (c) => {
      await c.open(c.domain.uid);
      await press(main(c.page), "Папка");
      await c.page.getByLabel("Имя новой папки").fill(c.name);
      await c.page.getByLabel("Имя новой папки").press("Enter");
      return { name: c.name, parentId: null };
    },
  },
  {
    how: "мастер хранилища",
    fits: (k) => isOf(k, "vms.archive/1"),
    make: async (c) => {
      await c.open(c.server.uid);
      await another(c.page, "Хранилище…");
      const box = dialog(c.page);
      const short = c.kind.kind.replace(/^archive\./, "");
      await box
        .locator("label")
        .filter({ has: c.page.getByText(called(c.kind, `stor.kind.${short}`), { exact: true }) })
        .getByRole("radio")
        .check();
      // Облако — не настоящий Amazon, а S3-совместимое по адресу из сети для примеров
      if (c.kind["x-archive"]?.address === "bucket") await press(box, "S3-совместимое");
      await press(box, "Далее");
      await box.getByLabel("Имя", { exact: true }).fill(c.name);
      await press(box, "Далее");
      const inside = await volumePlace(c, box);
      await press(box, "Далее");
      await expect(box.locator("dl")).toContainText(c.name);
      await press(box, "Создать хранилище");
      return { name: c.name, parentId: c.server.uid, inside };
    },
  },
  {
    how: "«Добавить том» хранилища",
    fits: (k) => isOf(k, "vms.volume/1"),
    make: async (c) => {
      // Последний том удаляют только с хранилищем (LAST_VOLUME), поэтому у своего хранилища один том уже есть. Второй том
      // ставят на другой диск: двух томов одного хранилища на диске нет
      const [first] = await freeDisks(c.server, c.api);
      const disk = first ?? "";
      const file = {
        disk,
        mode: "file",
        dir: `${disk}\\AxxonGoals\\${c.api.tag}`,
        file: `${c.api.tag}.afs`,
        sizeBytes: GB,
      };
      const archive = await c.parent("archive.local", { storage: "block", encrypted: false }, [
        { kind: "volume", properties: file },
      ]);
      await c.open(archive.uid);
      await fromMenu(c.page, "Добавить том");
      const box = dialog(c.page);
      const place = await volumePlace(c, box);
      await press(box, "Добавить в план");
      await apply(c.page);
      // Имя тома — его место
      const name: unknown = expect.stringContaining(c.api.tag);
      return { name, parentId: archive.uid, properties: { ...place, mode: "file" } };
    },
  },
  {
    how: "мастер устройств: камера по адресу",
    fits: (k) => isOf(k, "vms.camera/1"),
    make: async (c) => {
      const ip = `192.0.2.${String(10 + (parseInt(c.api.tag, 16) % 200))}`;
      await device(c, async (box) => {
        await box.getByLabel("Тип устройства").selectOption(c.kind.kind);
        await choose(box.getByLabel("Производитель", { exact: true }), "Hikvision");
        await choose(box.getByLabel("Модель", { exact: true }), "DS-2CD2143G2");
        await box.getByLabel("IP-адрес", { exact: true }).fill(ip);
        await box.getByLabel("Название", { exact: true }).fill(c.name);
      });
      return { name: c.name, parentId: null, properties: { ip, vendor: "Hikvision", model: "DS-2CD2143G2" } };
    },
  },
  {
    how: "мастер устройств: регистратор RTSP с каналами",
    fits: (k) => k.kind === "ipsrv",
    leaves: "camera",
    make: async (c) => {
      await device(c, async (box) => {
        await choose(box.getByLabel("Производитель", { exact: true }), "RTSP");
        await box.getByLabel("Каналы", { exact: true }).fill("2");
        await box.getByLabel("Каналы", { exact: true }).blur();
        await box.getByLabel("Шаблон адреса RTSP").fill(`rtsp://192.0.2.10/${c.api.tag}/{канал}`);
        await box.getByLabel("Название", { exact: true }).fill(c.name);
      });
      return { name: c.name, parentId: null };
    },
  },
  {
    how: "мастер устройств: источник событий",
    fits: (k) => isOf(k, "vms.pos/1"),
    make: async (c) => {
      await device(c, async (box) => {
        await box.getByLabel("Тип устройства").selectOption(c.kind.kind);
        await box.getByLabel("Адрес кассы или сервера").fill("192.0.2.20");
      });
      return { parentId: null, properties: { ip: "192.0.2.20" } };
    },
  },
  {
    how: "мастер устройств: контроллер СКУД",
    fits: (k) => isOf(k, "vms.acs/1") && atRoot(k),
    make: async (c) => {
      await device(c, async (box) => {
        await box.getByLabel("Тип устройства").selectOption(c.kind.kind);
        // Поле принимает любой текст: берём то, что на сервере уже работает
        const [like] = await c.api.units(`kind=${c.kind.kind}&limit=1`);
        const { vendor = "ACFA", model = "Emulator" } = like?.properties ?? {};
        await choose(box.getByLabel("Производитель", { exact: true }), String(vendor));
        await choose(box.getByLabel("Модель", { exact: true }), String(model));
        await box.getByLabel("Название", { exact: true }).fill(c.name);
      });
      return { name: c.name, parentId: null };
    },
  },
  {
    how: "мастер единицы СКУД",
    fits: (k) => isOf(k, "vms.acs/1") || (k.kind === "relay" && under("acfa")(k)),
    make: async (c) => {
      const parent = await c.parent("acfa");
      await c.open(parent.uid);
      await press(main(c.page), "Добавить единицу");
      const made = await byWizard(c, called(c.kind, `acs.kind.${c.kind.kind}`));
      return { ...made, parentId: parent.uid };
    },
  },
  {
    how: "мастер детектора на камере",
    fits: (k) => isOf(k, "vms.detector/1"),
    make: async (c) => {
      const camera = await c.parent("camera");
      await c.open(camera.uid, "&tab=det");
      await press(main(c.page), "Детектор");
      const box = dialog(c.page);
      await box
        .locator(".cp-det", { hasText: /^Движение/ })
        .first()
        .getByRole("radio")
        .check();
      await press(box, "Далее");
      await press(box, "Далее");
      await press(box, "Далее");
      await press(c.page, /^Создать 1 детектор/);
      await expect(c.page.getByText("Создан 1 детектор")).toBeVisible({ timeout: wait(15_000) });
      return { parentId: camera.uid, properties: { detectorKind: "motion" } };
    },
  },
  {
    how: "«Создать поддетектор» в карточке детектора",
    fits: (k) => isOf(k, "vms.subdetector/1"),
    make: async (c) => {
      const like = await c.api.pick("subdet");
      const { properties } = await c.api.unit(like.parentId ?? "");
      const camera = await c.parent("camera");
      const same = Object.fromEntries(
        ["detectorKind", "analyticsKind", "builtin"].flatMap((key) =>
          properties[key] === undefined ? [] : [[key, properties[key]]],
        ),
      );
      const det = await c.parent("det", { parentId: camera.uid, ...same });
      await c.open(det.uid);
      await fromMenu(c.page, "Создать поддетектор…");
      await c.page.getByLabel("Найти тип поддетектора…").fill("Остановка");
      await c.page.getByLabel("Найти тип поддетектора…").press("Enter");
      await c.page.locator(".dw-sub").getByLabel("Имя", { exact: true }).fill(c.name);
      await apply(c.page);
      return { name: c.name, parentId: det.uid, properties: { subdetectorKind: "stop" } };
    },
  },
  {
    how: "«Поток» в карточке камеры",
    fits: (k) => isOf(k, "vms.stream/1"),
    make: async (c) => {
      // Потоки ведёт консоль, а не камера. Поля нет в схеме — система такого выбора не даёт
      const kind = c.kinds.find((k) => k.kind === "camera");
      const camera = await c.parent("camera", kind && settable(kind, "streamsMode") ? { streamsMode: "console" } : {});
      await c.open(camera.uid, "&tab=vid");
      await press(main(c.page), "Поток");
      const box = dialog(c.page);
      await box.getByLabel("Имя", { exact: true }).fill(c.name);
      await submit(c.page, "Создать", c.api.tag);
      return { name: c.name, parentId: camera.uid };
    },
  },
  {
    how: "«Скрипт» на странице «Скрипты»",
    fits: (k) => isOf(k, "vms.script/1"),
    make: async (c) => {
      await c.open(c.server.uid);
      await c.page.getByRole("tab", { name: "Автоматизация" }).click();
      await c.page.getByRole("treeitem", { name: /^Скрипты/ }).click();
      await press(main(c.page), "Скрипт");
      const box = dialog(c.page);
      await box.getByLabel("Имя").fill(c.name);
      await box.getByRole("combobox", { name: "Сервер" }).selectOption(c.server.uid);
      await submit(c.page, "Создать", c.api.tag);
      // Выключен: на чужом сервере код не должен запуститься
      return { name: c.name, parentId: c.server.uid, properties: { enabled: false, sourceType: "body" } };
    },
  },
  {
    how: "«Плагин…» сервера",
    fits: (k) => !!k.origin?.plugin && under("server")(k),
    make: async (c) => {
      await c.open(c.server.uid);
      await another(c.page, "Плагин…");
      return { ...(await bySchema(c, "Модуль")), parentId: c.server.uid };
    },
  },
  {
    how: "«Добавить на сервер…» в срезе «Детекторы»",
    fits: (k) => inGroup(k, "detsrv"),
    make: async (c) => {
      await c.open(c.domain.uid);
      await c.page
        .getByRole("button", { name: /^Детекторы/ })
        .first()
        .click();
      await main(c.page).getByRole("button", { name: "Добавить на сервер", exact: true }).first().click();
      return { ...(await byWizard(c, called(c.kind, `svc.kind.${c.kind.kind}`))), parentId: c.server.uid };
    },
  },
  {
    how: "«Службу…» сервера",
    fits: (k) => k["x-ui-category"]?.some((x) => x.view === "sys") === true,
    make: async (c) => {
      await c.open(c.server.uid);
      await another(c.page, "Службу…");
      const made = await byWizard(c, called(c.kind, `svc.kind.${c.kind.kind}`));
      return under("server")(c.kind)
        ? { ...made, parentId: c.server.uid }
        : { ...made, parentId: null, properties: { serverId: c.server.uid } };
    },
  },
  {
    how: "«Объект» на карточке домена",
    fits: atRoot,
    make: async (c) => {
      await c.open(c.domain.uid);
      await press(main(c.page), "Объект");
      return { ...(await bySchema(c, "Вид")), parentId: null };
    },
  },
  {
    how: "«Добавить» или «Объект» на карточке родителя",
    fits: (k) => (k.createParents ?? []).length > 0,
    make: async (c) => {
      const parent = await c.parent(c.kind.createParents?.[0] ?? "");
      await c.open(parent.uid);
      await expect(main(c.page)).toContainText(parent.name, { timeout: wait(10_000) });
      // Родитель, которого консоль не знает, — «Добавить»; у знакомого рядом с его кнопками — «Объект»
      const add = main(c.page).getByRole("button", { name: /^(Добавить|Объект)$/ });
      const shown = await add.waitFor({ timeout: wait(5_000) }).then(
        () => true,
        () => false,
      );
      if (!shown) throw new Error("на карточке родителя нет кнопки «Добавить» или «Объект»");
      await add.click();
      return { ...(await bySchema(c, "Вид")), parentId: parent.uid };
    },
  },
];

/** Удаление спрашивает, что делать с файлами записей. */
const keepsFiles = (k: KindFull) => "keepFiles" in (k.deleteOptions?.properties ?? {});
/** Удалить из меню карточки: вопрос с числом, у хранилища и тома — вместе с файлами, потом отсчёт. */
async function removeFromMenu(page: Page, kind: KindFull) {
  await fromMenu(page, /^Удалить/);
  const box = dialog(page);
  if (keepsFiles(kind)) await box.getByRole("radio", { name: /^Удалить (файлы|объекты)/ }).check();
  await box.getByRole("textbox").fill("1");
  await press(box, "Удалить");
  await skipCountdown(page);
}

const rulesOf = async (api: Api) =>
  (await api.can("listRules")) ? api.all<{ id: string; version: string }>("/rules?limit=200") : [];
/** Что есть на сервере: объекты и правила, без версий и состояния. */
async function world(api: Api) {
  const units = await api.units("limit=1000");
  const rules = await rulesOf(api);
  return new Map<string, string>([
    ...units.map((u): [string, string] => [
      u.uid,
      JSON.stringify([u.kind, u.name, u.parentId, u.folders ?? [], u.properties]),
    ]),
    ...rules.map((r): [string, string] => [r.id, "правило"]),
  ]);
}

/** Диск целиком — том с записями, который не подключён ни к одному хранилищу. */
async function leftWhole(server: Unit, disk: string, api: Api): Promise<boolean> {
  if (!(await api.can("runKindAction"))) return false;
  const finder = ((await api.kinds()) as KindFull[]).find(
    (k) => k["x-archive"]?.address === "disk" && k.actions?.some((a) => a.id === "findVolumes"),
  );
  if (!finder) return false;
  const byPath = !!finder.actions?.find((a) => a.id === "findVolumes")?.params?.properties?.["path"];
  const path = disk.startsWith("/") ? disk : `${disk}\\`;
  const same = (at = "") => at.replace(/[\\/]+$/, "").toUpperCase() === disk.replace(/[\\/]+$/, "").toUpperCase();
  try {
    const { result } = await api.send<{ result: { items: { disk?: string; mode?: string }[] } }>(
      "POST",
      `/kinds/${finder.kind}/actions/findVolumes`,
      { params: { serverId: server.uid, ...(byPath && { path }) } },
    );
    return result.items.some((v) => v.mode === "part" && same(v.disk));
  } catch (e) {
    // Чужой сервер может не ответить о своём диске: консоль тогда тоже считает, что записей не видно
    if (strict) throw e;
    return false;
  }
}
/** Диски сервера, где есть место под том и нет тома-раздела, ни подключённого, ни прежнего: системный — последним. */
async function freeDisks(server: Unit, api: Api): Promise<string[]> {
  const { observed } = (server.status ?? {}) as {
    observed?: { disks?: { disk: string; system?: boolean; freeBytes?: number }[] };
  };
  const parts = new Set<unknown>();
  for (const a of await api.units(`parentId=${server.uid}&implements=vms.archive/1&limit=200`))
    for (const v of await api.units(`parentId=${a.uid}&limit=200`))
      if (v.properties["mode"] === "part") parts.add(v.properties["disk"]);
  const disks = (observed?.disks ?? []).filter((d) => !parts.has(d.disk) && (d.freeBytes ?? Infinity) >= 2 * GB);
  for (const d of disks) if (await leftWhole(server, d.disk, api)) parts.add(d.disk);
  return disks
    .filter((d) => !parts.has(d.disk))
    .toSorted((a, b) => Number(a.system === true) - Number(b.system === true))
    .map((d) => d.disk);
}
/** Сервер, где вид можно создать: на связи, с местом под том, без хранилища, которое на сервере бывает одно. */
async function serverFor(kind: KindFull, api: Api): Promise<Unit> {
  const spec = kind["x-archive"];
  const disks = isOf(kind, "vms.volume/1") ? 2 : spec?.address === "disk" ? 1 : 0;
  for (const server of await api.units("kind=server&limit=200")) {
    if (!server.domainId || server.status?.link === "offline" || server.properties["allocated"] === false) continue;
    if (server.denied?.length || (disks > 0 && (await freeDisks(server, api)).length < disks)) continue;
    if (spec?.serverWide && (await api.units(`kind=${kind.kind}&parentId=${server.uid}&limit=1`)).length) continue;
    return server;
  }
  throw new Missing(`нет сервера на связи${disks ? `, у которого свободны диски (нужно ${String(disks)})` : ""}`);
}

/** Значение обязательного поля для родителя, которого сценарий заводит сам. */
function required(kind: KindFull, tag: string): Record<string, unknown> {
  const props = kind.schema?.properties ?? {};
  return Object.fromEntries(
    (kind.schema?.required ?? []).map((name) => {
      const p = props[name];
      const types = [p?.type ?? "string"].flat();
      const number = types.includes("integer") || types.includes("number");
      const plain = types.includes("null") ? null : types.includes("boolean") ? false : number ? 1 : `g${tag}`;
      return [name, p?.default ?? p?.enum?.[0] ?? plain];
    }),
  );
}

/** Один вид: создать, проверить, удалить, проверить. */
async function lifeOf(kind: KindFull, how: Path, base: Omit<Ctx, "kind" | "name" | "parent" | "open">, url: string) {
  const { api, page, kinds, domain } = base;
  let step = "подготовка";
  const start = await world(api);
  /** Объекты цели — по ответам сервера этой странице: на чужом сервере в это время работают люди */
  const answered = new Set<string>();
  /** И правила, которые появились вместе с ними: запись по движению у камеры, правило мастера у детектора */
  const newRules = new Set<string>();
  const operations = new Set<string>();
  /** Запросы страницы на создание, ответ на которые ещё не прочитан */
  let waiting = 0;
  /** Что страница просила удалить */
  const asked: { id: string; options?: { keepFiles?: boolean } }[] = [];
  interface Changed {
    id: string;
    change: string;
  }
  interface Answer {
    id?: string;
    done?: { units?: Unit[]; rules?: Changed[] }[];
  }
  const note = (rules: Changed[] = []) => {
    for (const r of rules) if (r.change === "created") newRules.add(r.id);
  };
  const read = async (req: Request, at: string) => {
    const res = await req.response();
    if (!res?.ok()) return;
    const body = (await res.json()) as Answer;
    if (at.endsWith("/operations") && body.id) operations.add(body.id);
    if (at.endsWith("/rules") && body.id) newRules.add(body.id);
    for (const d of Array.isArray(body.done) ? body.done : []) {
      for (const u of d.units ?? []) answered.add(u.uid);
      note(d.rules);
    }
  };
  page.on("request", (req) => {
    const at = new URL(req.url()).pathname;
    if (req.method() === "DELETE") asked.push({ id: decodeURIComponent(at.split("/").pop() ?? "") });
    if (req.method() !== "POST") return;
    if (/\/(units|operations|rules)$/.test(at)) {
      waiting += 1;
      // Ответ, который не прочитался, остаётся в waiting: уборка о нём скажет
      void read(req, at).then(
        () => (waiting -= 1),
        () => undefined,
      );
    }
    if (!/\/(objects\/delete|operations)$/.test(at)) return;
    const { items = [] } = req.postDataJSON() as {
      items?: { id?: string; uid?: string; delete?: unknown; options?: { keepFiles?: boolean } }[];
    };
    for (const i of items)
      if (i.id ?? i.delete) asked.push({ id: i.id ?? i.uid ?? "", ...(i.options && { options: i.options }) });
  });
  /** Созданное, вместе с шагами операций; done — все операции закончились. */
  const created = async () => {
    let done = true;
    for (const id of operations) {
      const op = await api.get<{ state: string; items: { createdId?: string; rules?: Changed[] }[] }>(
        `/operations/${id}`,
      );
      if (op.state !== "done") done = false;
      for (const i of op.items) {
        if (i.createdId) answered.add(i.createdId);
        note(i.rules);
      }
    }
    return done;
  };
  /** Все ответы пришли, операции закончились. Не дождались — false. */
  const settled = async () => {
    for (const end = Date.now() + wait(30_000); Date.now() < end; await new Promise((r) => setTimeout(r, 200)))
      if (waiting === 0 && (await created())) return true;
    return false;
  };
  /** Объекты, которые сейчас есть на сервере. Ошибка чтения — ошибка, а не «объекта нет». */
  const alive = async (uids: string[]) => (uids.length ? api.units(`ids=${uids.join(",")}`) : []);
  const drop = async (uid: string) => {
    const [unit] = await alive([uid]);
    if (!unit) return;
    const k = kinds.find((x) => x.kind === unit.kind);
    // DELETE, а не /objects/delete: домен удаляют только так
    await api.send(
      "DELETE",
      `/units/${encodeURIComponent(uid)}${k && keepsFiles(k) ? "?keepFiles=false" : ""}`,
      undefined,
      { "If-Match": `"${unit.version}"` },
    );
  };
  const own: Unit[] = [];
  /** Всё, что сценарий завёл сам, с вложенными: у своего хранилища есть и свой том */
  const given = new Set<string>();
  api.undo(`удалить своё (${kind.kind})`, async () => {
    // Своё — то, что назвал сервер, и то, в чьём имени метка цели: ответ мог не дойти до страницы
    const fresh = (await api.units("limit=1000")).filter((u) => !start.has(u.uid));
    const mine = new Set(fresh.filter((u) => answered.has(u.uid) || u.name.includes(api.tag)).map((u) => u.uid));
    // Вложенное уйдёт с родителем: последний том, например, отдельно не удаляют
    for (const u of fresh) if (mine.has(u.uid) && !mine.has(u.parentId ?? "")) await drop(u.uid);
    // Что пережило родителя: камеры регистратора
    for (const u of await alive([...mine])) await drop(u.uid);
    const left = newRules.size ? (await rulesOf(api)).filter((r) => newRules.has(r.id)) : [];
    if (left.length) await api.deleteObjects(left.map(({ id, version }) => ({ id, version })));
    if (lost) {
      const names = fresh.filter((u) => !mine.has(u.uid)).map((u) => `${u.kind} «${u.name}» ${u.uid}`);
      throw new Error(
        `сервер не ответил на запрос консоли: созданное могло остаться. Новое за это время: ${names.join("; ") || "нет"}`,
      );
    }
  });
  let lost = false;
  const c: Ctx = {
    ...base,
    kind,
    name: api.mark("Проба"),
    parent: async (code, properties = {}, children) => {
      const back = step;
      step = "подготовка (свой родитель)";
      const k = kinds.find((x) => x.kind === code);
      if (!k) throw new Error(`нет вида родителя ${code}`);
      const { parentId, ...rest } = properties;
      const res = await api.send<{ done: { units: Unit[] }[]; failed: unknown[] }>("POST", "/units", {
        idempotencyKey: crypto.randomUUID(),
        items: [
          {
            kind: code,
            name: api.mark("Родитель"),
            ...(typeof parentId === "string"
              ? { parentId }
              : atRoot(k)
                ? { domainId: domain.uid }
                : { parentId: base.server.uid }),
            properties: {
              ...required(k, api.tag),
              ...(isOf(k, "vms.camera/1") && CAMERA),
              // Без хранилища камера встаёт на названный сервер: бэкенд NGP иначе её не создаёт
              ...(isOf(k, "vms.camera/1") && settable(k, "serverId") && { serverId: base.server.uid }),
              ...rest,
            },
            ...(children && { children }),
          },
        ],
      });
      const unit = res.done[0]?.units[0];
      if (!unit) throw new Error(`родитель ${code} не создан: ${JSON.stringify(res.failed).slice(0, 300)}`);
      own.push(unit);
      for (const u of res.done[0]?.units ?? []) {
        given.add(u.uid);
        answered.add(u.uid);
      }
      step = back;
      return unit;
    },
    open: (uid, more = "") => openConsole(page, url, `#node=${encodeURIComponent(uid)}${more || "&tab=gen"}`, true),
  };
  try {
    step = `создание (${how.how})`;
    const { inside: child, ...want } = await how.make(c);

    step = "сервер после создания";
    const find = async () => {
      await created();
      return (await alive([...answered])).filter((u) => u.kind === kind.kind && !given.has(u.uid));
    };
    await expect
      .poll(async () => (await find()).length, { message: "консоль создала один объект", timeout: wait(10_000) })
      .toBe(1);
    const [made] = await find();
    if (!made) throw new Error("объект пропал сразу после создания");
    const { uid } = made;
    // Имя, которого у объекта не изменить (Unit.writable), сервер даёт сам: NGP имени потока не хранит
    const { name, ...rest } = want;
    expect({ name: made.name, parentId: made.parentId, properties: made.properties }).toMatchObject({
      ...rest,
      ...(name !== undefined && may(made, "name") && { name }),
    });
    expect(made.name.trim(), "у объекта есть имя").not.toBe("");
    const units = await api.units("limit=1000");
    const byId = new Map(units.map((u) => [u.uid, u]));
    const within = (u: Unit | undefined, top: string): boolean =>
      u !== undefined && (u.uid === top || within(byId.get(u.parentId ?? ""), top));
    const inside = units.filter((u) => within(u, uid)).map((u) => u.uid);
    if (child) expect(inside.map((x) => byId.get(x)?.properties)).toContainEqual(expect.objectContaining(child));
    // Лишнее: на своём стенде — всё новое, на чужом — то, что назвали ответы сервера этой странице
    const extra = units.filter(
      (u) =>
        !start.has(u.uid) &&
        (!foreign || answered.has(u.uid)) &&
        !inside.includes(u.uid) &&
        !own.some((o) => within(u, o.uid)),
    );
    expect(
      extra.map((u) => `${u.kind} «${u.name}»`),
      "консоль создала только это",
    ).toEqual([]);
    for (const x of inside) answered.add(x);

    step = "экран после создания";
    await c.open(uid);
    await expect(main(page), "карточка называет объект").toContainText(made.name, { timeout: wait(10_000) });

    step = "удаление";
    await page.clock.install();
    await c.open(uid);
    await expect(main(page)).toContainText(made.name, { timeout: wait(10_000) });
    await removeFromMenu(page, kind);

    step = "сервер после удаления";
    const stay = inside.filter((x) => byId.get(x)?.kind === how.leaves && byId.get(x)?.parentId === uid);
    const gone = inside.filter((x) => !stay.some((s) => within(byId.get(x), s)));
    await expect
      .poll(async () => (await alive(gone)).map((u) => `${u.kind} «${u.name}»`), {
        message: "объекта и его содержимого на сервере нет",
        timeout: wait(10_000),
      })
      .toEqual([]);
    expect(
      asked.map((x) => x.id).filter((id) => start.has(id)),
      "консоль просила удалить чужое",
    ).toEqual([]);
    if (keepsFiles(kind))
      expect(asked.find((x) => x.id === uid)?.options, "файлы записей удалены вместе с объектом").toEqual({
        keepFiles: false,
      });
    for (const u of await alive(stay)) expect(u.parentId, "камеры регистратора остались без родителя").toBeNull();
    expect(await alive(stay), "камеры регистратора остались").toHaveLength(stay.length);
    for (const x of stay) await drop(x);
    if (newRules.size)
      await expect
        .poll(async () => (await rulesOf(api)).filter((r) => newRules.has(r.id)).length, {
          message: "правил, которые появились вместе с объектом, на сервере нет",
          timeout: wait(10_000),
        })
        .toBe(0);
    for (const u of own.toReversed()) await drop(u.uid);
    if (!foreign) {
      await expect
        .poll(
          async () => {
            const end = await world(api);
            return {
              lost: [...start].filter(([id, was]) => end.get(id) !== was).map(([id]) => id),
              extra: [...end.keys()].filter((id) => !start.has(id)),
            };
          },
          { message: "остальное на сервере — каким было", timeout: wait(5_000) },
        )
        .toEqual({ lost: [], extra: [] });
    }
  } catch (e) {
    if (e instanceof Missing) throw e;
    const text = (e instanceof Error ? e.message : String(e)).replace(/\u001b\[[0-9;]*m/g, "");
    if (process.env["GOALS_DEBUG"]) {
      const file = `${process.env["GOALS_DEBUG"]}/${kind.kind.replace(/\W/g, "_")}`;
      await page.screenshot({ path: `${file}.png` }).catch(() => undefined);
      console.log(
        `${kind.kind}: ${step}\n${text}\n${await page
          .locator("body")
          .ariaSnapshot()
          .catch(() => "")}`,
      );
    }
    throw new Error(`${step} — ${text.replace(/\s+/g, " ").slice(0, 400)}`, { cause: e });
  } finally {
    // Вкладку закроют сразу после этого, а ответ, который не пришёл, уборке уже не прочитать
    lost = !(await settled().catch(() => false));
  }
}

for (let part = 0; part < PARTS; part++)
  test(`создать и удалить объект каждого вида, часть ${String(part + 1)}`, async ({ stand, api, context }, info) => {
    test.skip(!RUN, "ночной сценарий: GOALS_FIELDS=1");
    await api.need("createUnits", "deleteObjects", "deleteUnit");
    const all = (await api.kinds()) as KindFull[];
    const kinds = all.filter(
      (k) =>
        k.capabilities?.includes("create") && k.capabilities.includes("delete") && (!ONLY || ONLY.includes(k.kind)),
    );
    const mine = kinds.filter((_, i) => i % PARTS === part);
    test.setTimeout(wait(60_000 + mine.length * 90_000));
    const failed: string[] = [];
    const say = (type: string, text: string) => {
      info.annotations.push({ type, description: text });
      console.log(`${type}: ${text}`);
    };
    for (const kind of mine) {
      const known = KNOWN[kind.kind];
      const how = PATHS.find((x) => x.fits(kind));
      if (!how) {
        failed.push(`${kind.kind}: нет пути создания: сценарий не знает, как этот вид создают из консоли`);
        continue;
      }
      const page = await context.newPage();
      const ownApi = new Api(stand.url, info);
      try {
        const server = await serverFor(kind, ownApi);
        const domain = await ownApi.unit(server.domainId ?? "");
        await lifeOf(kind, how, { page, api: ownApi, kinds: all, domain, server }, stand.url);
        if (known) failed.push(`${kind.kind}: в KNOWN, а прошёл — ошибку исправили, снимите строку`);
      } catch (e) {
        const text = e instanceof Error ? e.message : String(e);
        // Нет подходящего сервера — не ошибка консоли, но на demo он есть всегда
        if (e instanceof Missing && !strict) say("пропуск", `${kind.kind}: ${text}`);
        else if (known && text.startsWith(known.fails)) say("известная ошибка", `${kind.kind}: ${known.why}`);
        else failed.push(`${kind.kind}: ${text}`);
      } finally {
        await page.close();
        await ownApi.cleanup().catch((e: unknown) => {
          failed.push(`${kind.kind}: ${e instanceof Error ? e.message : String(e)}`);
        });
      }
    }
    if (failed.length) console.log(failed.join("\n"));
    expect(failed, "создание и удаление").toEqual([]);
  });
