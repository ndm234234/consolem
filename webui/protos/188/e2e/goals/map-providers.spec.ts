import type { Locator, Page } from "@playwright/test";
import { type Api, expect, foreign, night, openConsole, test, type Unit, wait } from "./goal.ts";
import {
  dig,
  isTree,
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

// Ц-6, часть 2 (docs/tests-reorg.md, раздел 10): «Опции» → «Карты». Человек добавляет домену каждого поставщика карт,
// которого знает система, и задаёт каждое его поле — оба предела числа и середину — и каждый ключ. Правки ждут
// «Применить»: до него сервер прежний, после — у поставщика этого домена ровно введённое, у остальных доменов всё
// прежнее. Удалил поставщика — на сервере нет ни его, ни ключей.
// Подпись поля → поле контракта знает эта таблица, а не код консоли.

interface Field {
  label: string;
  at: string;
  by: "input" | "switch";
  /** По кругам: в одном круге масштабы идут по порядку — сервер его проверяет */
  values: [string, string, string];
  number?: true;
  /** Карточка, если подпись на странице не одна */
  card?: string;
}
interface Provider {
  id: string;
  label: string;
  fields: Field[];
  /** Подпись поля ключа → свойство домена */
  keys: Record<string, string>;
}
const text = (label: string, at: string, values: Field["values"]): Field => ({ label, at, by: "input", values });
const number = (label: string, at: string, values: Field["values"]): Field => ({
  ...text(label, at, values),
  number: true,
});
const enabled: Field = { label: "Включён", at: "enabled", by: "switch", values: ["off", "on", "off"] };
const urls = (label: string, at: string, tail = "") =>
  text(label, at, [
    `https://one.local/${at}${tail}`,
    `http://two.local:8080/${at}${tail}`,
    `https://three.local/${at}${tail}`,
  ]);
/** Масштабы и центр. shift — у слоёв Google числа разные: перепутанный слой виден */
const view = (shift = 0) => [
  number("Масштаб — не меньше", "zoomMin", ["0", "19", String(2 + shift)]),
  number("Масштаб — не больше", "zoomMax", ["0", "19", String(15 + shift)]),
  number("Масштаб при открытии", "zoomDefault", ["0", "19", String(8 + shift)]),
  number("Центр: широта", "center.lat", ["-90", "90", `${String(55 + shift)}.75`]),
  number("Центр: долгота", "center.lon", ["-180", "180", `${String(37 + shift)}.61`]),
];
const name = (word: string) => text("Название", "name", [`${word} 1`, `${word}-2`, `${word} №3`]);
const SEARCH = [urls("Адрес сервиса поиска", "geocodingUrl"), urls("Адрес сервиса подсказок", "suggestUrl")];
const LAYERS = { map: "Карта", hybrid: "Гибрид", satellite: "Спутник" };

const PROVIDERS: Provider[] = [
  {
    id: "osm",
    label: "OpenStreetMap",
    fields: [enabled, name("Улицы"), urls("Адрес карты", "tileUrl", "/{z}/{x}/{y}.png"), ...view(), ...SEARCH],
    keys: { "Ключ API": "mapOsmKey", "Токен DaData": "mapOsmDadataToken", "Секрет DaData": "mapOsmDadataSecret" },
  },
  {
    id: "google",
    label: "Google Maps",
    fields: [
      { ...name("Гугл"), card: "" },
      ...Object.entries(LAYERS).flatMap(([layer, title], i) =>
        [enabled, name(title), ...view(i)].map((f) => ({
          ...f,
          at: `layers.${layer}.${f.at}`,
          card: `Слой «${title}»`,
        })),
      ),
    ],
    keys: { "Ключ API": "mapGoogleKey" },
  },
  {
    id: "yandex",
    label: "Яндекс Карты",
    fields: [enabled, name("Город"), ...view(), ...SEARCH],
    keys: {
      "Ключ API": "mapYandexKey",
      "Ключ поиска адресов": "mapYandexGeocodeKey",
      "Ключ подсказок": "mapYandexSuggestKey",
    },
  },
  {
    id: "2gis",
    label: "2ГИС",
    fields: [enabled, name("Дома"), ...view(), ...SEARCH],
    keys: { "Ключ API": "map2gisKey", "Ключ поиска адресов": "map2gisGeocodeKey" },
  },
];

const main = (page: Page) => page.getByRole("main");
const form = (page: Page) => main(page).locator(".mp-form");
const row = (page: Page, title: string) =>
  main(page)
    .getByRole("group", { name: "Поставщики карт", exact: true })
    .getByRole("button")
    .filter({ hasText: title });
/** Поле на экране. Карточка без имени — первая: её заголовок — название поставщика, а его меняют */
function control(page: Page, f: Field): Locator {
  const cards = form(page).getByRole("group");
  const scope =
    f.card === undefined
      ? form(page)
      : f.card
        ? form(page).getByRole("group", { name: f.card, exact: true })
        : cards.first();
  return f.by === "switch"
    ? scope.getByRole("switch", { name: f.label, exact: true })
    : scope.getByLabel(f.label, { exact: true });
}
const shown = async (page: Page, f: Field) =>
  f.by === "switch"
    ? (await control(page, f).getAttribute("aria-checked")) === "true"
      ? "on"
      : "off"
    : control(page, f).inputValue();
const savedAs = (f: Field, value: string) => (f.by === "switch" ? value === "on" : f.number ? Number(value) : value);

const mapsSchema = async (api: Api) => (await schemaOf(api)).properties?.["mapProviders"]?.properties ?? {};
const at = (schema: Schema | undefined, path: string) =>
  path.split(".").reduce<Schema | undefined>((x, key) => x?.properties?.[key], schema);
/** Поставщики, которых знает система, с теми полями и ключами, которые она объявила. */
async function known(api: Api): Promise<Provider[]> {
  const domain = (await schemaOf(api)).properties ?? {};
  const maps = await mapsSchema(api);
  return PROVIDERS.filter((p) => p.id in maps).map((p) => ({
    ...p,
    fields: p.fields.filter((f) => at(maps[p.id], f.at)),
    keys: Object.fromEntries(Object.entries(p.keys).filter(([, key]) => key in domain)),
  }));
}
const savedIn = (d: Unit) => {
  const saved = d.properties["mapProviders"];
  return isTree(saved) ? saved : {};
};
async function openMaps(page: Page, d: Unit, several: boolean) {
  await page.getByRole("tab", { name: "Опции", exact: true }).click();
  await page.locator("#aside").getByRole("button", { name: "Карты", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Карты");
  if (several) await main(page).getByLabel("Карты домена").selectOption(d.uid);
  await expect(main(page).getByText(`Эти карты видят все клиенты домена «${d.name}»`)).toBeVisible();
}
async function apply(page: Page, d: Unit) {
  await main(page).getByRole("button", { name: "Применить", exact: true }).click();
  await expect(
    page
      .locator(".toast-i, .ttu")
      .filter({ hasText: `Поставщики карт применены — «${d.name}»` })
      .last(),
  ).toBeVisible();
  await expect(main(page).getByText("Не применено")).toBeHidden();
}
const withProvider = (was: State, d: Unit, id: string, patch: Tree): State => ({
  ...was,
  domains: { ...was.domains, [d.uid]: merged(was.domains[d.uid] ?? {}, { mapProviders: { [id]: patch } }) },
});

test.describe("поставщики карт", () => {
  test("в таблице — каждое поле и каждый ключ из контракта", async ({ api }) => {
    test.skip(foreign, "сверка с контрактом этого репозитория — на своём стенде");
    // Контракт расширяют раньше консоли: новое поле не должно останавливать чужой push
    test.skip(!night, "ночная проверка: GOALS_FIELDS=1 (test-map.yml)");
    const maps = await mapsSchema(api);
    const leaves = (s: Schema, path = ""): string[] =>
      s.properties
        ? Object.entries(s.properties).flatMap(([key, x]) => leaves(x, path ? `${path}.${key}` : key))
        : [path];
    expect(
      PROVIDERS.map((p) => p.id),
      "поставщики системы — в таблице",
    ).toEqual(expect.arrayContaining(Object.keys(maps)));
    for (const p of await known(api)) {
      const schema = maps[p.id] ?? {};
      expect(p.fields.map((f) => f.at).toSorted(), `«${p.label}»: поля`).toEqual(leaves(schema).toSorted());
      for (const f of p.fields) {
        const { minimum, maximum } = at(schema, f.at) ?? {};
        const limits = [minimum, maximum].filter((x) => x !== undefined);
        expect(
          f.values.map((v) => savedAs(f, v)),
          `«${p.label}», «${f.label}»: оба предела`,
        ).toEqual(expect.arrayContaining(limits));
      }
    }
    const secrets = Object.entries((await schemaOf(api)).properties ?? {}).flatMap(([key, s]) =>
      s.writeOnly && key.startsWith("map") && key !== "mapApiKey" ? [key] : [],
    );
    expect((await known(api)).flatMap((p) => Object.values(p.keys)).toSorted(), "ключи").toEqual(secrets.toSorted());
  });

  for (const { id, label } of PROVIDERS)
    test(`«${label}»: добавить, задать каждое поле и ключ, удалить`, async ({ page, api, stand }) => {
      test.setTimeout(wait(90_000));
      await api.need("patchUnit");
      api.absent(
        !Object.keys(await mapsSchema(api)).length,
        "система не знает поставщиков карт (vms.domain.maps/1 1.1)",
      );
      const p = (await known(api)).find((x) => x.id === id);
      // Набор demo — Axxon One: поставщиков карт для России в нём нет, их объявляет набор intellect-x
      test.skip(!p, `система не объявила поставщика «${label}»`);
      const online = (await api.units("implements=core.domain/1")).filter((d) => !offline(d));
      // Чужого поставщика не трогаем: его ключ потом не вернуть
      const domain = online.find((d) => !(id in savedIn(d)));
      api.absent(!domain, `поставщик «${label}» есть у каждого домена`);
      if (!p || !domain) return;
      await keepOptions(api, { domain: ["mapProviders"] });
      const writes: string[] = [];
      page.on("request", (r) => {
        const { pathname } = new URL(r.url());
        if (/^\/(operations|units\/[^/]+)$/.test(pathname) && r.method() !== "GET") writes.push(pathname);
      });
      await openConsole(page, stand.url);
      await openMaps(page, domain, online.length > 1);
      await main(page).getByRole("button", { name: "Добавить поставщика" }).click();
      await page.getByRole("menuitem", { name: label, exact: true }).click();
      await expect(row(page, label)).toContainText("новый");

      let title = label;
      for (const round of [0, 1, 2] as const) {
        const was = await stateOf(api);
        writes.length = 0;
        let patch: Tree = {};
        for (const f of p.fields) {
          const value = f.values[round];
          if (f.by === "input") await control(page, f).fill(value);
          else if ((await shown(page, f)) !== value) await control(page, f).click();
          await expect.poll(() => shown(page, f), { message: `«${f.label}» показывает введённое` }).toBe(value);
          patch = merged(patch, put(f.at, savedAs(f, value)));
        }
        const keys = Object.entries(p.keys).map(
          ([field, key]) => [field, key, `TEST-${key}-${String(round)}`] as const,
        );
        for (const [field, , value] of keys) await form(page).getByLabel(field, { exact: true }).fill(value);
        expect(writes, "до «Применить» на сервер ничего не ушло").toEqual([]);

        const want = withProvider(was, domain, id, patch);
        await apply(page, domain);
        await settled(api, want, `круг ${String(round + 1)}: у «${domain.name}» — введённое, больше ничего`);
        const saved = (await api.unit(domain.uid)) as Unit & { secrets?: Record<string, boolean> };
        expect(Object.keys(savedIn(saved)).toSorted(), "добавлен один поставщик").toEqual(
          [...Object.keys(savedIn(domain)), id].toSorted(),
        );
        for (const [field, key] of keys) expect(saved.secrets?.[key], `«${field}»: сервер хранит ключ`).toBe(true);
        expect(JSON.stringify(saved), "ключей сервер не отдаёт").not.toContain("TEST-");

        title = String(dig(patch, "name"));
        await page.reload();
        await openMaps(page, domain, online.length > 1);
        await row(page, title).click();
        for (const f of p.fields)
          await expect.poll(() => shown(page, f), { message: `«${f.label}» после перезагрузки` }).toBe(f.values[round]);
        for (const [field] of keys) await expect(form(page).getByLabel(field, { exact: true })).toHaveValue("");
      }

      const left = await stateOf(api);
      await form(page).getByRole("button", { name: "Удалить поставщика" }).click();
      const ask = page.getByRole("dialog");
      await ask.getByRole("textbox").fill("1");
      await ask.getByRole("button", { name: "Удалить поставщика" }).click();
      await settled(api, left, "до «Применить» поставщик на месте");
      await apply(page, domain);
      await expect(row(page, title)).toBeHidden();
      const gone = (await api.unit(domain.uid)) as Unit & { secrets?: Record<string, boolean> };
      expect(Object.keys(savedIn(gone)).toSorted(), "удалён один поставщик").toEqual(
        Object.keys(savedIn(domain)).toSorted(),
      );
      for (const key of Object.values(p.keys)) expect(gone.secrets?.[key], `${key} стёрт`).toBeFalsy();
    });
});
