import type { Page } from "@playwright/test";
import { expect, onPageError, test } from "../stand.ts";

// Обход: каждый вид объекта со всеми вкладками и каждый раздел со своими страницами.
// На любом экране у кнопок, полей и окон есть имя, id не повторяются, браузер молчит, сырых ключей нет.
test.use({ ui: "new" });

const CHECK = `(() => {
  const bad = [];
  const seen = (e) => e.checkVisibility({ visibilityProperty: true }) && !e.closest("[aria-hidden=true]");
  const byId = (ids) => ids.split(/\\s+/).filter(Boolean).map((id) => document.getElementById(id)?.textContent ?? "").join(" ");
  const inner = (e) => [...e.childNodes].map((n) =>
    n.nodeType === 3 ? n.textContent : n.nodeType !== 1 || n.getAttribute("aria-hidden") === "true" ? ""
      : n.getAttribute("aria-label") || n.getAttribute("alt") || inner(n)).join("");
  const isField = (e) => /^(INPUT|SELECT|TEXTAREA)$/.test(e.tagName);
  const name = (e) => byId(e.getAttribute("aria-labelledby") ?? "").trim() || e.getAttribute("aria-label")
    || [...(e.labels ?? [])].map(inner).join(" ").trim() || (isField(e) ? "" : inner(e).trim()) || e.title || e.placeholder;
  const roles = ["button", "tab", "checkbox", "switch", "menuitem", "treeitem", "option", "slider", "combobox", "dialog"];
  const controls = "button, a[href], input:not([type=hidden]), select, textarea, iframe, " + roles.map((r) => "[role=" + r + "]").join();
  for (const e of document.querySelectorAll(controls))
    if (seen(e) && !name(e)) bad.push("без имени: " + e.outerHTML.slice(0, 160));
  const ids = [...document.querySelectorAll("[id]")].map((e) => e.id);
  for (const id of new Set(ids)) if (id && ids.indexOf(id) !== ids.lastIndexOf(id)) bad.push("id дважды: " + id);
  for (const e of document.querySelectorAll("[aria-hidden=true] :is(button, input)"))
    if (e.checkVisibility() && e.tabIndex >= 0) bad.push("фокус на скрытом: " + e.outerHTML.slice(0, 160));
  if (document.documentElement.scrollWidth > innerWidth + 1) bad.push("страница шире окна");
  const text = document.body.innerText;
  for (const raw of text.match(/undefined|\\[object|\\bNaN\\b|Invalid Date|\\{[a-z]+\\}/g) ?? []) bad.push("сырое: " + raw);
  return bad;
})()`;

/** Часть обхода: виды объектов (каждый KIND_PARTS-й по списку /kinds) или разделы. Части идут параллельно. */
type Part = { kinds: number } | "rail";
const KIND_PARTS = 3;

async function walk(page: Page, url: string, lang: string, part: Part) {
  const problems = new Set<string>();
  let at = "";
  onPageError(page, (e) => problems.add(`${at}: ${e}`));
  // Firefox кладёт сюда и свои советы, и обрыв шрифта при уходе со страницы
  // Safari так говорит о файле, который страница загрузила заранее и ещё не взяла
  const own = /^\[JavaScript (Warning|Error: "downloadable font)|was preloaded using link preload but not used/;
  page.on("console", (m) => {
    if (/error|warning/.test(m.type()) && !own.test(m.text())) problems.add(`${at}: ${m.text()}`);
  });
  // Готовность экрана: запросы (кроме потока событий) и ленивые части загружены, кадр нарисован
  const pending = new Set<object>();
  page.on("request", (r) => r.resourceType() !== "eventsource" && pending.add(r));
  page.on("requestfinished", (r) => pending.delete(r));
  page.on("requestfailed", (r) => pending.delete(r));
  // Строкой, как CHECK: у сценариев нет типов DOM
  const frames = () => page.evaluate("new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)))");
  const settle = async () => {
    for (let quiet = 0; quiet < 2;) {
      await frames();
      if (pending.size) {
        quiet = 0;
        await expect.poll(() => pending.size, { intervals: [20], timeout: 15_000 }).toBe(0);
      } else quiet++;
    }
  };
  const look = async (where: string) => {
    at = where;
    await settle();
    for (const p of await page.evaluate<string[]>(CHECK)) problems.add(`${at}: ${p}`);
  };
  const get = async <T>(path: string) => ((await (await fetch(url + path)).json()) as { items: T[] }).items;
  const open = async (link: string) => {
    pending.clear();
    // Каждый вид — с чистой страницы. Перезагрузка вместо about:blank даёт 409 от POST …/discovery:
    // новая страница начинает поиск раньше, чем сервер узнал об уходе прежней (docs/tests-reorg.md, раздел 6, шаг 5)
    await page.goto("about:blank");
    await page.goto(`${url}/webui/dist/e2e/index.html?lang=${lang}${link}`);
    await page.locator("main").waitFor();
  };
  if (part !== "rail") {
    const kinds = await get<{ kind: string }>("/kinds");
    for (const [n, { kind }] of kinds.entries()) {
      if (n % KIND_PARTS !== part.kinds) continue;
      const [unit] = await get<{ uid: string }>(`/units?kind=${encodeURIComponent(kind)}&limit=1`);
      if (!unit) continue;
      await open(`#node=${encodeURIComponent(unit.uid)}`);
      await look(kind);
      const tabs = page.locator("main .hd .tabs .tab");
      for (let i = 1; i < (await tabs.count()); i++) {
        await tabs.nth(i).click();
        await look(`${kind}, вкладка ${i}`);
      }
    }
    return [...problems];
  }
  const rail = page.locator("#rail [role=tab]");
  await open("");
  for (let i = 1; i < (await rail.count()); i++) {
    await rail.nth(i).click();
    await look(`раздел ${i}`);
    const rows = page.locator("aside .n, aside [role=treeitem]");
    for (let k = 0; k < Math.min(12, await rows.count()); k++) {
      const row = rows.nth(k);
      if (!(await row.isVisible())) continue;
      await row.click();
      await look(`раздел ${i}, строка ${k}`);
      const tabs = page.locator("main .tabs .tab, main [role=tab]");
      for (let n = 1; n < Math.min(4, await tabs.count()); n++) {
        if (await tabs.nth(n).isEnabled()) await tabs.nth(n).click();
        await look(`раздел ${i}, строка ${k}, вкладка ${n}`);
      }
    }
  }
  return [...problems];
}

const PARTS: readonly [string, Part][] = [
  ...Array.from({ length: KIND_PARTS }, (_, k): [string, Part] => [`виды ${k + 1}/${KIND_PARTS}`, { kinds: k }]),
  ["разделы", "rail"],
];
for (const [lang, fixture] of [
  ["ru", "demo"],
  ["en", "demo"],
  ["ar-XB", "demo"],
  ["ru", "agents"],
  ["ru", "one-domain"],
] as const)
  for (const [name, part] of PARTS)
    test(`обход экранов: ${lang}, набор ${fixture}, ${name}`, async ({ page, openApp, stand, browserName }) => {
      test.skip(browserName !== "chromium" && lang !== "ru", "языки — в одном браузере");
      test.setTimeout(240_000);
      await openApp(`?lang=${lang}`, fixture);
      await page.getByRole("treeitem").first().waitFor();
      expect(await walk(page, stand.url, lang, part)).toEqual([]);
    });

test("окно и мастер: Tab не выходит, после закрытия фокус там, откуда открыли", async ({ page, openApp }) => {
  await openApp("#node=10000001-0000-4000-8000-000000000000&tab=gen");
  const dialog = page.getByRole("dialog");
  const check = async (button: string, close: () => Promise<void>) => {
    const opener = page.getByRole("main").getByRole("button", { name: button, exact: true });
    await opener.focus();
    await page.keyboard.press("Enter");
    await expect(dialog).toBeVisible();
    for (let i = 0; i < 30; i++) {
      await page.keyboard.press("Tab");
      await expect(dialog.locator(":focus")).toHaveCount(1);
    }
    await close();
    await expect(dialog).toHaveCount(0);
    await expect(opener).toBeFocused();
  };
  await page.getByRole("main").getByRole("button", { name: "Общие" }).click();
  await check("Удалить домен", () => page.keyboard.press("Escape"));
  // Мастер Esc не закрывает: начатое не должно пропасть
  await check("Добавить устройства", () =>
    dialog
      .getByRole("button", { name: /^Закрыть/ })
      .first()
      .click(),
  );
});
