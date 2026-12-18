import type { Page } from "@playwright/test";
import { type Api, applyPlan, expect, type Kind, openConsole, strict, test, type Unit, wait } from "./goal.ts";

// Ц-3 (docs/tests-reorg.md, раздел 10): «переименование работает у каждого объекта», «включить и выключить можно у каждого
// объекта». Виды и объекты — с сервера цели (GET /kinds, возможности rename и enable), не из нашего набора: на чужом
// сервере сценарий проверяет его виды. Каждый вид — свой шаг с чистой страницы; провал одного не останавливает другие,
// итог называет все виды с ошибкой.

/** Части идут параллельно, как у walk.spec.ts: каждый PARTS-й вид по списку /kinds. Разобрать один вид:
 * GOALS_PARTS=1 GOALS_KIND=stream (через запятую — несколько) — шаг печатает ошибку целиком. */
const PARTS = Number(process.env["GOALS_PARTS"] ?? 3);
const ONLY = process.env["GOALS_KIND"]?.split(",") ?? null;

/** Известная ошибка: «Ещё» → «Переименовать» ничего не делает, когда строки объекта нет в дереве (поле имени живёт
 * в строке). Сценарий узнаёт её по поведению, но только у этих видов: хранилище бывает вне раскладки «Оборудование»,
 * поток — вне «Папок», у объекта вида test.perunit нет родителя. У другого вида та же картина — провал: значит, ссылка
 * перестала выделять строку. Исправят — заметка пропадёт сама. */
const NO_ROW_KINDS = new Set(["archive.local", "stream", "test.perunit"]);
const NO_ROW =
  "известная ошибка — «Ещё» → «Переименовать» ничего не делает и ничего не говорит, когда строки объекта нет в дереве (2026-12-18); имя не проверено";

/** Ошибки вида, которые сценарий уже нашёл: шаг вида должен падать именно так (fails — начало текста ошибки). Прошёл —
 * ошибку исправили, строку снимите. */
const KNOWN: Record<string, { why: string; fails: string }> = {
  "rename:det": {
    why: "/kinds объявляет rename, а в интерфейсе пути нет: в меню строки нет «Переименовать», «Имя» в карточке и в «Все параметры» только для чтения (2026-12-18)",
    fails: "det: поле «Имя» в «Все параметры»",
  },
  "rename:volume": {
    why: "/kinds объявляет rename, а меню прячет «Переименовать» у тома (useUnitMenu, named), «Имя» в «Все параметры» только для чтения (2026-12-18)",
    fails: "volume: поле «Имя» в «Все параметры»",
  },
};
/** Виды без объекта в наборе demo: там шаг не проверяет ничего, и это не провал. */
const EMPTY_IN_DEMO = new Set(["rename:archive.cloud"]);

/** Открыть консоль по ссылке в новой вкладке (прежняя закрывается): черновик вкладки в неё не переходит. */
type Open = (hash: string) => Promise<Page>;
/** Итог шага вида: проверен, не проверен (нет объекта) или упёрся в известную ошибку. */
type Checked = "checked" | "skipped" | "known";
type Check = (open: Open, api: Api, kind: string, notes: string[]) => Promise<Checked>;

const skip = (notes: string[], why: string): Checked => {
  notes.push(why);
  return "skipped";
};

/** Объект, который можно трогать: размещённый, не «нераспределённый» из поиска в сети, без запретов и с правом на поле
 * (Unit.writable; нет списка — всё, что объявил вид), как судит консоль (core/kinds/abilities.ts). */
const may = (u: Unit, field: string) =>
  !u.parentId?.startsWith("unalloc:") &&
  !u.denied?.length &&
  (!u.writable || u.writable.includes(field) || u.writable.includes(`properties.${field}`));
const main = (page: Page) => page.getByRole("main");
const nameField = (page: Page) => main(page).getByRole("textbox", { name: "Имя", exact: true }).first();
/** Путь над карточкой: последний пункт — имя открытого объекта. */
const path = (page: Page) => page.getByRole("navigation", { name: "Путь к объекту" });

/** Меню «Ещё» карточки; есть пункт — нажать его, нет — закрыть меню. */
async function moreItem(page: Page, name: string) {
  await main(page).getByRole("button", { name: "Ещё", exact: true }).first().click();
  await expect(page.getByRole("menu")).toBeVisible();
  const item = page.getByRole("menuitem", { name, exact: true });
  if (await item.count()) {
    await item.click();
    return true;
  }
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  return false;
}

/** Строка объекта в дереве: консоль открыта ссылкой на него, строка выбрана. */
const row = (page: Page, name: string) => page.getByRole("treeitem", { selected: true }).filter({ hasText: name });

/** Меню строки дерева; есть пункт — нажать его, нет — закрыть меню. */
async function rowItem(page: Page, unit: Unit, name: string) {
  // Дерево грузится после карточки и под нагрузкой не сразу: ждём строку дольше, чем меню
  if (
    !(await row(page, unit.name)
      .waitFor({ timeout: wait(10_000) })
      .then(
        () => true,
        () => false,
      ))
  )
    return false;
  await row(page, unit.name).click({ button: "right" });
  await expect(page.getByRole("menu")).toBeVisible();
  const item = page.getByRole("menuitem", { name, exact: true });
  if (await item.count()) {
    await item.click();
    return true;
  }
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  return false;
}

/** Новое имя видно: в пути над карточкой, в строке дерева или в поле «Имя». */
const shown = async (page: Page, name: string) =>
  (await path(page).filter({ hasText: name }).count()) > 0 ||
  (await page.getByRole("treeitem").filter({ hasText: name }).count()) > 0 ||
  ((await nameField(page).count()) > 0 && (await nameField(page).inputValue()) === name);

/** Переименовать, как пользователь: меню строки дерева → «Ещё» карточки → поле «Имя» карточки → «Все параметры». */
const rename: Check = async (open, api, kind, notes) => {
  const unit = (await api.units(`kind=${encodeURIComponent(kind)}&limit=50`)).find((u) => may(u, "name"));
  if (!unit) return skip(notes, `${kind}: на сервере нет объекта, которому можно сменить имя, — не проверено`);
  await api.keep(unit.uid);
  const page = await open(`#node=${encodeURIComponent(unit.uid)}`);
  const name = api.mark("Новое имя");
  const via = (await rowItem(page, unit, "Переименовать"))
    ? "меню строки"
    : (await moreItem(page, "Переименовать"))
      ? "«Ещё» карточки"
      : "";
  if (via) {
    const field = page.getByRole("treeitem").getByRole("textbox");
    const opened = await field.waitFor({ timeout: wait(5_000) }).then(
      () => true,
      () => false,
    );
    if (!opened && via === "«Ещё» карточки" && !(await row(page, unit.name).count())) {
      expect(NO_ROW_KINDS.has(kind), `${kind}: ссылка на объект не выделила строку в дереве`).toBe(true);
      notes.push(`${kind}: ${NO_ROW}`);
      return "known";
    }
    await expect(field, `${kind}: «Переименовать» из ${via} открыл поле имени`).toBeFocused();
    await field.fill(name);
    await page.keyboard.press("Enter");
  } else if ((await nameField(page).count()) && (await nameField(page).isEditable())) {
    await nameField(page).fill(name);
  } else {
    notes.push(
      `${kind}: имя меняется только в «Все параметры»: нет пункта «Переименовать» и поля «Имя», которое можно править`,
    );
    expect(await moreItem(page, "Все параметры"), `${kind}: переименовать из интерфейса нельзя`).toBe(true);
    await expect(nameField(page), `${kind}: поле «Имя» в «Все параметры»`).toBeEditable();
    await nameField(page).fill(name);
  }
  expect(await applyPlan(page), `${kind}: новое имя попало в план`).toBe(true);
  await expect.poll(async () => (await api.unit(unit.uid)).name, { message: `${kind}: имя на сервере` }).toBe(name);
  await page.reload();
  await expect.poll(() => shown(page, name), { message: `${kind}: новое имя на экране после перезагрузки` }).toBe(true);
  return "checked";
};

/** Переключатель объекта: свой «Включён…», а у объекта внутри чужой карточки (поддетектор) — с его именем. */
async function switchOf(page: Page, unit: Unit) {
  const any = main(page)
    .getByRole("switch", { name: /^(Включ|.+ включ[её]н)/ })
    .first();
  const own = main(page).getByRole("switch", { name: unit.name, exact: true }).first();
  // Карточка дорисовывается: свой переключатель поддетектора появляется позже переключателя детектора
  await expect(any.or(own).first()).toBeVisible();
  const mine = await own.waitFor({ timeout: wait(2_000) }).then(
    () => true,
    () => false,
  );
  return mine ? own : any;
}

/** Выключить и включить обратно (или наоборот): обе стороны, каждая — до сервера и экрана после перезагрузки. */
const toggle: Check = async (open, api, kind, notes) => {
  const all = (await api.units(`kind=${encodeURIComponent(kind)}&limit=50`)).filter((u) => may(u, "enabled"));
  // Вид объявил enable: свойства нет — объект включён. Сперва объект, где оно записано явно
  const unit =
    all.find((u) => typeof u.properties["enabled"] === "boolean") ??
    all.find((u) => u.properties["enabled"] === undefined);
  if (!unit) return skip(notes, `${kind}: нет объекта, который можно включать, — не проверено`);
  const was = unit.properties["enabled"] !== false;
  // Выключение каскадом выключает вложенные (датчики и реле канала), включение их не возвращает: уборка — и им.
  // Сначала вложенные, потом сам объект: уборка идёт в обратном порядке и включает объект раньше них
  for (const child of await api.units(`parentId=${encodeURIComponent(unit.uid)}&limit=200`))
    if (typeof child.properties["enabled"] === "boolean") await api.keep(child.uid, ["enabled"]);
  await api.keep(unit.uid, ["enabled"]);
  const hash = `#node=${encodeURIComponent(unit.uid)}`;
  let page = await open(hash);
  let sw = await switchOf(page, unit);
  await expect(sw, `${kind}: переключатель в карточке`).toHaveAttribute("aria-checked", String(was));
  for (const to of [!was, was]) {
    const word = to ? "включить" : "выключить";
    await sw.click();
    if (!(await applyPlan(page))) notes.push(`${kind}: переключатель пишет на сервер сразу, без плана`);
    await expect
      .poll(async () => (await api.unit(unit.uid)).properties["enabled"] !== false, {
        message: `${kind}: ${word} — enabled на сервере`,
      })
      .toBe(to);
    // Экран — в новой вкладке, а не перезагрузкой: после перезагрузки консоль иногда возвращает применённое черновиком
    // (находка 2026-12-18, docs/tests-reorg.md, 10.6), и следующий щелчок только отменил бы его
    page = await open(hash);
    sw = await switchOf(page, unit);
    await expect(sw, `${kind}: ${word} — переключатель в новой вкладке`).toHaveAttribute("aria-checked", String(to));
  }
  return "checked";
};

const label = (k: Kind) => (typeof k.label === "string" ? k.label : (k.label.text ?? k.kind));

for (const [what, ability, check] of [
  ["переименование", "rename", rename],
  ["включение и выключение", "enable", toggle],
] as const)
  for (let part = 0; part < PARTS; part++)
    test(`${what} у каждого вида, часть ${String(part + 1)}`, async ({ context, stand, api }) => {
      await api.need("patchUnit");
      const kinds = (await api.kinds()).filter(
        (k, n) => n % PARTS === part && k.capabilities?.includes(ability) && (!ONLY || ONLY.includes(k.kind)),
      );
      test.setTimeout(wait(30_000 + kinds.length * 30_000));
      if (strict && !ONLY)
        expect(
          kinds.map((k) => k.kind),
          `${what}: на demo у части есть виды`,
        ).not.toEqual([]);
      const notes: string[] = [];
      const failed: string[] = [];
      let checked = 0;
      for (const kind of kinds)
        await test.step(`${label(kind)} (${kind.kind})`, async () => {
          const known = KNOWN[`${ability}:${kind.kind}`];
          let error = "";
          let result: Checked = "checked";
          // Свои вкладки и чистый вид дерева: черновик и раскрытые ветки прошлого вида не попадают в следующий
          let page: Page | undefined;
          let clean = true;
          const open: Open = async (hash) => {
            await page?.close();
            page = await context.newPage();
            await openConsole(page, stand.url, hash, clean);
            clean = false;
            return page;
          };
          try {
            result = await check(open, api, kind.kind, notes);
          } catch (e) {
            // Снимок вида, который упал, — в отчёт теста: по нему видно, что было на экране
            await page
              ?.screenshot({ path: test.info().outputPath(`${kind.kind.replace(/\W/g, "_")}.png`) })
              .catch(() => undefined);
            error = (e instanceof Error ? e.message : String(e))
              .split("\n")
              .slice(0, ONLY ? 14 : 1)
              .join(" | ");
          } finally {
            await page?.close();
          }
          const key = `${ability}:${kind.kind}`;
          if (result === "checked" && !error) checked += 1;
          if (known && error.startsWith(known.fails)) notes.push(`${kind.kind}: известная ошибка — ${known.why}`);
          else if (known && error) failed.push(`${kind.kind}: не та ошибка, что в KNOWN — ${error}`);
          else if (known && result === "checked")
            failed.push(`${kind.kind}: прошёл, хотя в KNOWN — ошибку исправили, снимите строку`);
          else if (error) failed.push(`${kind.kind}: ${error}`);
          else if (result === "skipped" && strict && !EMPTY_IN_DEMO.has(key))
            failed.push(`${kind.kind}: на наборе demo нечего проверить — объект пропал из набора?`);
        });
      for (const n of notes) test.info().annotations.push({ type: "заметка", description: n });
      expect(failed, `${what}: виды с ошибкой`).toEqual([]);
      // На demo каждой части есть что проверить; на другом наборе и чужом сервере часть бывает пустой
      if (strict && kinds.length) expect(checked, `${what}: проверен хотя бы один вид`).toBeGreaterThan(0);
    });
