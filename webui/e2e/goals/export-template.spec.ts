import type { Locator, Page } from "@playwright/test";
import { type Api, expect, foreign, night, openConsole, strict, test, type Unit, wait } from "./goal.ts";
import {
  dig,
  keepOptions,
  merged,
  offline,
  put,
  type Schema,
  schemaOf,
  settled,
  type State,
  stateOf,
  type Tree,
} from "./options-state.ts";
import { applyOptions, foot } from "../options-plan.ts";

// Ц-6, часть 2 (docs/tests-reorg.md, раздел 10): «Опции» → «Шаблон экспорта». Человек задаёт каждое поле шаблона —
// каждое значение списка, оба предела числа, все четыре блока, оба файла — на странице и в окне «Увеличить». Правки ждут
// «Применить»: до него сервер прежний, после — в шаблоне этого домена ровно введённое, у остальных доменов всё прежнее.
// Подпись поля → поле контракта знает эта таблица, а не код консоли.

interface Field {
  label: string;
  at: string;
  by: "select" | "input";
  values: [enter: string, saved: unknown][];
  bad?: [enter: string[], says: string];
}
/** Блоки листа: пункт «Что двигать» → поле шаблона */
const BLOCKS = {
  Комментарий: "blocks.comment",
  Кадр: "blocks.frame",
  "Дата и время": "blocks.time",
  "Область знака": "watermarkArea",
} as const;
const SIDES = { "Слева, %": "left", "Сверху, %": "top", "Справа, %": "right", "Снизу, %": "bottom" } as const;
type Box = Record<(typeof SIDES)[keyof typeof SIDES], number>;
const FILES = { "Фон страницы": "backgroundFileId", "Водяной знак": "watermarkFileId" } as const;
type FileLabel = keyof typeof FILES;

const main = (page: Page) => page.getByRole("main");
const says = (page: Page, text: string) => page.locator(".toast-i, .ttu").filter({ hasText: text }).last();
const type = async (control: Locator, value: string) => {
  await control.fill(value);
  await control.press("Enter");
};
const exportSchema = async (api: Api) => (await schemaOf(api)).properties?.["export"] ?? {};
async function fieldsOf(api: Api, domain: Unit): Promise<Field[]> {
  const { orientation } = (await exportSchema(api)).properties ?? {};
  const status = domain.status as { observed?: { exportFonts?: string[] } } | null | undefined;
  const fonts = status?.observed?.exportFonts ?? [];
  if (strict) expect(fonts.length, "домен называет свои шрифты").toBeGreaterThan(1);
  return [
    {
      label: "Ориентация",
      at: "orientation",
      by: "select",
      values: Object.entries(orientation?.["x-enum-labels"] ?? {}).map(([id, x]) => [x.text ?? id, id]),
    },
    {
      label: "Шрифт",
      at: "font",
      by: fonts.length ? "select" : "input",
      values: (fonts.length ? fonts : ["Arial", "Times New Roman"]).map((x) => [x, x]),
    },
    {
      label: "Начертание",
      at: "fontStyle",
      by: "select",
      values: [
        ["Обычный", "regular"],
        ["Жирный", "bold"],
        ["Курсив", "italic"],
        ["Жирный курсив", "boldItalic"],
      ],
    },
    {
      label: "Размер",
      at: "fontSize",
      by: "input",
      values: [
        ["6", 6],
        ["36", 36],
        ["14", 14],
      ],
      bad: [["5", "37", "7.5", ""], "Ввести число от 6 до 36"],
    },
    {
      label: "Непрозрачность",
      at: "watermarkOpacity",
      by: "input",
      values: [
        ["100", 100],
        ["35", 35],
        ["0", 0],
      ],
      bad: [["101", "-1", ""], "Ввести число от 0 до 100"],
    },
  ];
}

const shown = (scope: Locator, f: Field) => {
  const control = scope.getByLabel(f.label, { exact: true });
  return f.by === "select" ? control.locator("option:checked").innerText() : control.inputValue();
};
const enter = async (scope: Locator, f: Field, value: string) => {
  const control = scope.getByLabel(f.label, { exact: true });
  await (f.by === "select" ? control.selectOption({ label: value }) : type(control, value));
};
// Палитра и код цвета — два поля с одним именем
const hex = (scope: Locator) => scope.getByLabel("Цвет текста", { exact: true }).and(scope.locator("[type=text]"));
const palette = (scope: Locator) => scope.getByLabel("Цвет текста", { exact: true }).and(scope.locator("[type=color]"));
const choose = (scope: Locator, block: string) => scope.getByLabel("Что двигать").selectOption({ label: block });
const boxOf = async (scope: Locator, block: string): Promise<Box> => {
  await choose(scope, block);
  const sides = await Promise.all(
    Object.entries(SIDES).map(
      async ([label, side]) => [side, Number(await scope.getByLabel(label).inputValue())] as const,
    ),
  );
  return Object.fromEntries(sides) as Box;
};
/** Поставить блок числами. Края блока не должны пересечься и по дороге, поэтому вперёд идёт дальний */
async function place(scope: Locator, block: string, to: Box) {
  const now = await boxOf(scope, block);
  const order = (["left", "top"] as const).flatMap((start): (keyof Box)[] => {
    const end = start === "left" ? "right" : "bottom";
    return to[end] > now[start] ? [end, start] : [start, end];
  });
  for (const side of order) {
    const label = Object.entries(SIDES).find(([, x]) => x === side)?.[0] ?? "";
    await type(scope.getByLabel(label), String(to[side]));
  }
  expect(await boxOf(scope, block), `«${block}» стоит, где поставили`).toEqual(to);
}

/** Страница шаблона и домен, чей шаблон правят. Записи на сервер — в writes */
async function open(page: Page, api: Api, url: string) {
  await api.need("patchUnit");
  await api.needSection("settings");
  api.absent(!(await exportSchema(api)).properties, "у домена нет шаблона экспорта (vms.domain.export/1)");
  const online = (await api.units("implements=core.domain/1")).filter((d) => !offline(d));
  const [domain] = online;
  api.absent(!domain, "на сервере нет домена на связи");
  if (!domain) throw new Error("нет домена");
  await keepOptions(api, { domain: ["export"] });
  const writes: string[] = [];
  page.on("request", (r) => {
    const { pathname } = new URL(r.url());
    if (/^\/(operations|files|units\/[^/]+)$/.test(pathname) && r.method() !== "GET")
      writes.push(`${r.method()} ${pathname}`);
  });
  await openConsole(page, url);
  await openPage(page);
  if (online.length > 1) await pickDomain(page, domain);
  return { domain, online, writes };
}
async function openPage(page: Page) {
  await page.getByRole("tab", { name: "Опции", exact: true }).click();
  await page.locator("#aside").getByRole("button", { name: "Шаблон экспорта", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Шаблон экспорта");
}
async function pickDomain(page: Page, d: Unit) {
  await main(page).getByLabel("Шаблон домена").selectOption(d.uid);
  await expect(main(page).getByText(`Шаблон действует на все выгрузки PDF домена «${d.name}»`)).toBeVisible();
}
const withExport = (was: State, d: Unit, patch: Tree): State => ({
  ...was,
  domains: { ...was.domains, [d.uid]: merged(was.domains[d.uid] ?? {}, { export: patch }) },
});

test.describe("шаблон экспорта", () => {
  test.beforeEach(() => {
    test.setTimeout(wait(90_000));
  });

  test("в таблице — каждое поле шаблона из контракта", async ({ api }) => {
    test.skip(foreign, "сверка с контрактом этого репозитория — на своём стенде");
    // Контракт расширяют раньше консоли: новое поле не должно останавливать чужой push
    test.skip(!night, "ночная проверка: GOALS_FIELDS=1 (test-map.yml)");
    const schema = await exportSchema(api);
    const domain = await api.pick("domain");
    const fields = await fieldsOf(api, domain);
    const mine = [...fields.map((f) => f.at), "color", ...Object.values(FILES), ...Object.values(BLOCKS)];
    const theirs = Object.entries(schema.properties ?? {}).flatMap(([key, s]) =>
      key === "blocks" ? Object.keys(s.properties ?? {}).map((b) => `blocks.${b}`) : [key],
    );
    expect(mine.toSorted(), "поля шаблона в таблице — те, что в контракте").toEqual(theirs.toSorted());
    const at = (path: string) => path.split(".").reduce<Schema | undefined>((x, k) => x?.properties?.[k], schema);
    for (const f of fields) {
      const { enum: list, minimum, maximum } = at(f.at) ?? {};
      const saved = f.values.map(([, x]) => x);
      const wanted = [...(list ?? []), minimum, maximum].filter((x) => x !== undefined);
      expect(saved, `«${f.label}»: все значения списка и оба предела`).toEqual(expect.arrayContaining(wanted));
    }
  });

  test("каждое поле и место каждого блока", async ({ page, api, stand }) => {
    const { domain, writes } = await open(page, api, stand.url);
    const fields = await fieldsOf(api, domain);
    const colors = ["#1A2B3C", "#FFFFFF"];
    // Числа у блоков разные: перепутанный блок или край виден
    const boxes = Object.keys(BLOCKS).map((name, i): [string, Box[]] => [
      name,
      [
        { left: 10 + i, top: 20 + i, right: 70 + i, bottom: 60 + i },
        { left: 0, top: 0, right: 100, bottom: 100 },
      ],
    ]);
    const zoom = page.getByRole("dialog");
    const rounds = Math.max(...fields.map((f) => f.values.length));
    for (let round = 0; round < rounds; round++) {
      // Второй круг — в окне «Увеличить»: там та же форма
      const scope = round === 1 ? zoom : main(page);
      if (round === 1) {
        await main(page).getByRole("button", { name: "Увеличить" }).click();
        await expect(zoom).toContainText(domain.name);
      }
      const was = await stateOf(api);
      let patch: Tree = {};
      writes.length = 0;
      for (const f of fields) {
        const [text, saved] = f.values[round] ?? [];
        if (text === undefined) continue;
        await enter(scope, f, text);
        patch = merged(patch, put(f.at, saved));
        await expect.poll(() => shown(scope, f), { message: `«${f.label}» показывает введённое` }).toBe(text);
      }
      const color = colors[round];
      if (color) {
        await type(hex(scope), color);
        patch = merged(patch, { color: color.toLowerCase() });
      }
      for (const [name, list] of boxes) {
        const box = list[round];
        if (!box) continue;
        await place(scope, name, box);
        patch = merged(patch, put(BLOCKS[name as keyof typeof BLOCKS], box));
      }
      expect(writes, "до «Применить» на сервер ничего не ушло").toEqual([]);
      const want = withExport(was, domain, patch);
      if (round === 1) {
        await expect(zoom).toContainText(/Не применено \d+ изменен/);
        await zoom.getByRole("button", { name: "Закрыть", exact: true }).last().click();
      }
      await applyOptions(page);
      await settled(api, want, `круг ${String(round + 1)}: в шаблоне «${domain.name}» — введённое, больше ничего`);

      await page.reload();
      await openPage(page);
      const saved = want.domains[domain.uid]?.["export"];
      for (const f of fields) {
        const text = f.values.find(([, x]) => x === dig(saved, f.at))?.[0];
        await expect.poll(() => shown(main(page), f), { message: `«${f.label}» после перезагрузки` }).toBe(text);
      }
      await expect(hex(main(page))).toHaveValue(String(dig(saved, "color")).toUpperCase());
      for (const [name, at] of Object.entries(BLOCKS))
        expect(await boxOf(main(page), name), `«${name}» после перезагрузки`).toEqual(dig(saved, at));
    }
  });

  test("цвет палитрой, места по умолчанию, «Сбросить»", async ({ page, api, stand }) => {
    const { domain, writes } = await open(page, api, stand.url);
    const scope = main(page);
    const defaults = (await exportSchema(api)).properties?.["blocks"]?.default as Record<string, Box> | undefined;
    const start = await stateOf(api);
    await palette(scope).fill("#00ff7f");
    await expect(hex(scope), "палитра и код — одно поле").toHaveValue("#00FF7F");
    await place(scope, "Кадр", { left: 20, top: 30, right: 60, bottom: 70 });
    await place(scope, "Область знака", { left: 5, top: 6, right: 7, bottom: 8 });
    await expect(foot(page).getByText(/^Не применено: 3 изменения/)).toBeVisible();
    await applyOptions(page);
    const saved = withExport(start, domain, {
      color: "#00ff7f",
      blocks: { frame: { left: 20, top: 30, right: 60, bottom: 70 } },
      watermarkArea: { left: 5, top: 6, right: 7, bottom: 8 },
    });
    await settled(api, saved, "цвет, место кадра и область знака");

    // Место знака — не блок листа: ссылка его не трогает
    await scope.getByRole("button", { name: "Места блоков по умолчанию" }).click();
    await applyOptions(page);
    const back = withExport(saved, domain, { blocks: defaults ?? {} });
    if (defaults) await settled(api, back, "блоки листа — на местах по умолчанию, знак — где был");

    const now = await stateOf(api);
    writes.length = 0;
    const [size, opacity] = ["Размер", "Непрозрачность"].map((x) => scope.getByLabel(x, { exact: true })) as [
      Locator,
      Locator,
    ];
    const old = [await size.inputValue(), await opacity.inputValue()];
    await type(size, "29");
    await type(opacity, "61");
    await place(scope, "Дата и время", { left: 1, top: 2, right: 3, bottom: 4 });
    // Файл ждёт «Применить» отдельно от полей
    const { png } = await pictures(page);
    const background = scope.locator(".xp-file").filter({ has: page.getByText("Фон страницы", { exact: true }) });
    await background.locator("input[type=file]").setInputFiles(png);
    await expect(background).toContainText(png.name);
    await expect(foot(page).getByText(/^Не применено: 4 изменения/)).toBeVisible();
    await foot(page).getByRole("button", { name: "Сбросить", exact: true }).click();
    await expect(foot(page)).toBeHidden();
    await expect(background).not.toContainText(png.name);
    await expect(size).toHaveValue(old[0] ?? "");
    await expect(opacity).toHaveValue(old[1] ?? "");
    // Файл сервер получил при выборе: плану нужен его номер. В шаблон он так и не попал
    expect(writes, "«Сбросить» на сервер ничего не шлёт").toEqual(["POST /files"]);
    await settled(api, now, "«Сбросить»: на сервере всё прежнее");
  });

  test("чего сервер не примет, консоль не отправит", async ({ page, api, stand }) => {
    const { domain, writes } = await open(page, api, stand.url);
    const scope = main(page);
    const start = await stateOf(api);
    const refused = async (control: Locator, value: string, why: string) => {
      const was = await control.inputValue();
      await type(control, value);
      await expect(says(page, why), `«${value}»: консоль называет предел`).toBeVisible();
      await expect(foot(page), `«${value}» в правки не попало`).toBeHidden();
      await type(control, was);
    };
    for (const f of await fieldsOf(api, domain))
      for (const value of f.bad?.[0] ?? [])
        await refused(scope.getByLabel(f.label, { exact: true }), value, f.bad?.[1] ?? "");
    for (const value of ["#12345", "красный", "#12345g"])
      await refused(hex(scope), value, "Ввести цвет в виде #RRGGBB, например #1A2B3C.");
    for (const block of Object.keys(BLOCKS)) {
      const box = await boxOf(scope, block);
      for (const value of ["101", "-1", "1.5"])
        await refused(scope.getByLabel("Справа, %"), value, "Ввести число от 0 до 100");
      const order = "Левая граница должна быть меньше правой, а верхняя — меньше нижней.";
      await refused(scope.getByLabel("Слева, %"), String(box.right), order);
      await refused(scope.getByLabel("Снизу, %"), String(box.top), order);
    }
    expect(writes, "на сервер ничего не ушло").toEqual([]);
    await settled(api, start, "шаблон прежний");
  });

  test("файлы: фон и водяной знак", async ({ page, api, stand }) => {
    await api.need("uploadFile", "getFileLink");
    const { domain, online, writes } = await open(page, api, stand.url);
    const kept = Object.values(FILES).some((f) => typeof dig(domain.properties, `export.${f}`) === "string");
    test.skip(foreign && kept, "у домена уже есть файл: прежний файл после замены серверу не вернуть");
    const images = await pictures(page);
    const scope = main(page);
    const row = (label: FileLabel) => scope.locator(".xp-file").filter({ has: page.getByText(label, { exact: true }) });
    const attach = (label: FileLabel, file: Picture) => row(label).locator("input[type=file]").setInputFiles(file);
    // Стенд в node адреса файла не даёт (stub://): показать картинку по нему нельзя. Адресом служат сами байты
    const chosen = new Map<string, string>();
    const src = (file: Picture) => `data:${file.mimeType};base64,${file.buffer.toString("base64")}`;
    await page.route(/\/files\/[^/]+\/link$/, async (route) => {
      const res = await route.fetch();
      const link = (await res.json()) as { url: string; name: string; size: number };
      const url = chosen.get(`${link.name}, ${String(link.size)}`);
      await route.fulfill({ response: res, json: link.url.startsWith("stub:") && url ? { ...link, url } : link });
    });
    const picture = { "Фон страницы": scope.locator("img.xp-bg"), "Водяной знак": scope.locator(".xp-wm-img img") };
    const start = await stateOf(api);

    // Не тот тип и больше 1 МБ — консоль говорит об этом сама
    const big = { ...images.png, name: "big.png", buffer: grown(images.png.buffer, 1024 * 1024 + 1) };
    for (const [label, file, why] of [
      ["Фон страницы", images.jpeg, "Файл «mark.jpg» не подходит. Выбрать файл PNG."],
      ["Водяной знак", images.gif, "Файл «mark.gif» не подходит. Выбрать файл PNG, JPEG, BMP."],
      ["Фон страницы", big, "Файл «big.png» больше 1 МБ. Выбрать файл меньше."],
      ["Водяной знак", big, "Файл «big.png» больше 1 МБ. Выбрать файл меньше."],
    ] as const) {
      await attach(label, file);
      await expect(row(label).getByRole("alert"), `${label}: ${file.name}`).toHaveText(why);
    }
    await expect(foot(page)).toBeHidden();
    expect(writes, "неподходящий файл на сервер не ушёл").toEqual([]);

    /** После «Применить»: файл на сервере — тот, что выбрали, и в своём поле */
    let now = start;
    const upload = async (files: Partial<Record<FileLabel, Picture>>) => {
      for (const [label, file] of Object.entries(files) as [FileLabel, Picture][]) {
        chosen.set(`${file.name}, ${String(file.buffer.length)}`, src(file));
        await attach(label, file);
        await expect(row(label)).toContainText(file.name);
      }
      await applyOptions(page);
      const saved = (await api.unit(domain.uid)).properties["export"] as Tree;
      const ids: Tree = {};
      for (const [label, file] of Object.entries(files) as [FileLabel, Picture][]) {
        const id = saved[FILES[label]];
        expect(id, `${label}: файл записан`).toEqual(expect.any(String));
        expect(id, `${label}: файл новый`).not.toBe(dig(now.domains[domain.uid], `export.${FILES[label]}`));
        ids[FILES[label]] = id;
        await sameFile(api, String(id), file);
        await expect(row(label)).toContainText("Файл на сервере");
      }
      now = withExport(now, domain, ids);
      await settled(api, now, "в шаблоне изменились только файлы");
      // После перезагрузки образец берёт картинку с сервера, а не из этой вкладки
      await page.reload();
      await openPage(page);
      if (online.length > 1) await pickDomain(page, domain);
      if (!foreign)
        for (const [label, file] of Object.entries(files) as [FileLabel, Picture][])
          await expect(picture[label], `${label}: на образце — этот файл`).toHaveAttribute("src", src(file));
    };
    // Ровно 1 МБ — ещё можно
    await upload({
      "Фон страницы": { ...images.png, buffer: grown(images.png.buffer, 1024 * 1024) },
      "Водяной знак": images.jpeg,
    });
    await upload({ "Водяной знак": images.bmp });
    await upload({ "Водяной знак": images.png });

    // «Убрать» и передумать
    await row("Фон страницы").getByRole("button", { name: "Убрать" }).click();
    await expect(row("Фон страницы")).toContainText("Файл уберётся при «Применить»");
    await row("Фон страницы").getByRole("button", { name: "Вернуть" }).click();
    await expect(foot(page)).toBeHidden();
    await settled(api, now, "«Вернуть»: файл на месте");
    for (const label of Object.keys(FILES) as FileLabel[]) {
      await row(label).getByRole("button", { name: "Убрать" }).click();
      await applyOptions(page);
      now = withExport(now, domain, { [FILES[label]]: null });
      await settled(api, now, `«Убрать»: нет только файла «${label}»`);
      await expect(row(label)).toContainText("Нет файла");
    }
  });

  test("у каждого домена свой шаблон: правки двух доменов не смешиваются", async ({ page, api, stand }) => {
    const { domain, online } = await open(page, api, stand.url);
    const other = online.find((d) => d.uid !== domain.uid);
    api.absent(!other, "на сервере меньше двух доменов на связи");
    if (!other) return;
    const size = main(page).getByLabel("Размер", { exact: true });
    const start = await stateOf(api);
    await type(size, "21");
    await pickDomain(page, other);
    await expect(size, "правка первого домена не видна во втором").toHaveValue(
      String(dig(start.domains[other.uid], "export.fontSize")),
    );
    await expect(main(page).getByLabel("Шаблон домена").locator(`option[value="${domain.uid}"]`)).toHaveText(
      `${domain.name} — есть правки`,
    );
    await type(size, "22");
    await expect(foot(page), "план — о правках обоих доменов").toContainText("Не применено: 2 изменения");
    await pickDomain(page, domain);
    await expect(size, "правка первого домена ждёт").toHaveValue("21");
    await applyOptions(page);
    const want = withExport(withExport(start, other, { fontSize: 22 }), domain, { fontSize: 21 });
    await settled(api, want, "у каждого домена — своё");
  });
});

// ── Файлы ──

interface Picture {
  name: string;
  mimeType: string;
  buffer: Buffer;
}
const grown = (data: Buffer, size: number) => Buffer.concat([data, Buffer.alloc(size - data.length)]);
/** Настоящие картинки: чужой сервер может смотреть внутрь файла. PNG и JPEG рисует браузер, BMP и GIF — байтами */
async function pictures(page: Page): Promise<Record<"png" | "jpeg" | "bmp" | "gif", Picture>> {
  const drawn = async (type: string) =>
    Buffer.from(
      await page.evaluate<string>(`(() => {
        const canvas = Object.assign(document.createElement("canvas"), { width: 24, height: 16 });
        const pen = canvas.getContext("2d");
        pen.fillStyle = "#c03020";
        pen.fillRect(3, 3, 12, 8);
        return canvas.toDataURL("${type}").split(",")[1];
      })()`),
      "base64",
    );
  const bmp = Buffer.alloc(58);
  bmp.write("BM");
  bmp.writeUInt32LE(58, 2);
  bmp.writeUInt32LE(54, 10);
  bmp.writeUInt32LE(40, 14);
  bmp.writeInt32LE(1, 18);
  bmp.writeInt32LE(1, 22);
  bmp.writeUInt16LE(1, 26);
  bmp.writeUInt16LE(24, 28);
  const gif = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");
  return {
    png: { name: "page.png", mimeType: "image/png", buffer: await drawn("image/png") },
    jpeg: { name: "mark.jpg", mimeType: "image/jpeg", buffer: await drawn("image/jpeg") },
    bmp: { name: "mark.bmp", mimeType: "image/bmp", buffer: bmp },
    gif: { name: "mark.gif", mimeType: "image/gif", buffer: gif },
  };
}
/** Файл на сервере — тот же: имя, тип, размер, а где у ссылки настоящий адрес — и байты */
async function sameFile(api: Api, id: string, file: Picture) {
  const link = await api.get<{ url: string; name?: string; type?: string; size?: number }>(`/files/${id}/link`);
  expect({ name: link.name, type: link.type, size: link.size }).toEqual({
    name: file.name,
    type: file.mimeType,
    size: file.buffer.length,
  });
  // Стенд в node настоящего адреса не даёт: stub://
  if (link.url.startsWith("stub:")) return;
  const got = await fetch(new URL(link.url, api.url));
  expect(Buffer.from(await got.arrayBuffer()).equals(file.buffer), `${file.name}: байты те же`).toBe(true);
}
