import type { Locator, Page, Request } from "@playwright/test";
import { expect, startStand, test } from "../stand.ts";

// Пределы — docs/react-plan.md, раздел 5. Их держит набор large; на xl числа только печатаем.
const LIMIT = { start: 2000, click: 300, big: 500, letter: 150, stream: 2000, stop: 200 };
const FIXTURE = process.env["CONSOLEM_FIXTURE"] ?? "large";
/** Пауза в наборе, после которой консоль ищет (src/ui/SearchBox.tsx). */
const TYPING = 300;

interface Step {
  name: string;
  ms: number;
  limit: number;
  /** Самая долгая остановка страницы */
  stop: number;
  requests: string[];
}

/** Сколько страница молчит, прежде чем начать следующий шаг, и сколько этого ждать, мс */
const QUIET = 400;
const QUIET_WAIT = 30_000;

/** Один шаг: что сделать и чего ждать на экране. Время — до появления, запросы — пока страница не стихнет. */
function meter(page: Page, url: string) {
  const steps: Step[] = [];
  let requests: string[] = [];
  const going = new Set<Request>();
  let last = 0;
  page.on("request", (r) => {
    const path = r.url().replace(url, "");
    if (/^\/(webui|stream)/.test(path)) return;
    requests.push(`${r.method()} ${path.replace(/[0-9a-f-]{36}/g, "…")}`);
    going.add(r);
  });
  const end = (r: Request) => {
    if (going.delete(r)) last = Date.now();
  };
  page.on("requestfinished", end);
  page.on("requestfailed", end);
  // Не waitForLoadState("networkidle"): это состояние наступает один раз за загрузку, на следующих шагах оно уже есть, и
  // шаг начинался, пока ответ прошлого ещё шёл
  const quiet = async () => {
    const from = Date.now();
    while (going.size > 0 || Date.now() - Math.max(last, from) < QUIET) {
      if (Date.now() - from > QUIET_WAIT)
        throw new Error(`Страница не стихла: ${[...going].map((r) => r.url()).join(", ")}`);
      await page.waitForTimeout(50);
    }
  };
  const longest = () => page.evaluate(() => (globalThis as { longest?: number }).longest ?? 0);
  return {
    steps,
    step: async (name: string, limit: number, act: () => Promise<unknown>, ready: Locator) => {
      requests = [];
      await page.evaluate(() => ((globalThis as { longest?: number }).longest = 0)).catch(() => undefined);
      const from = Date.now();
      await act();
      // Дольше предела: медленный шаг попадает в таблицу, а не обрывает замер
      await ready.first().waitFor({ timeout: 60_000 });
      const ms = Date.now() - from;
      await quiet();
      steps.push({ name, ms, limit, stop: await longest(), requests: [...requests] });
    },
  };
}

test(`скорость на наборе ${FIXTURE}`, async ({ page }) => {
  const stand = await startStand(["--page", "--fixture", FIXTURE]);
  // Текстом: у типов Node нет "longtask"
  await page.addInitScript(`longest = 0;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) longest = Math.max(longest, e.duration);
    }).observe({ entryTypes: ["longtask"] });`);
  const { steps, step } = meter(page, stand.url);
  const main = page.getByRole("main");
  const rows = page.getByRole("treeitem");
  const rail = (name: string) => page.getByRole("tab", { name, exact: true });
  // В имени кнопки после названия — число: «Камеры ≈248 750»
  const slice = (name: string) =>
    page.getByRole("group", { name: "Срез дерева" }).getByRole("button", { name: new RegExp(`^${name}( |$)`) });
  const tab = (name: string) => main.locator(".tabs").getByRole("button", { name, exact: true });
  const letters: number[] = [];
  try {
    // Стенд строит набор при первом запросе, это не работа консоли
    const warm = async (path: string) =>
      (await (await fetch(stand.url + path)).json()) as { items?: { uid: string }[] };
    const domains = await warm("/units?implements=core.domain%2F1");
    await warm(`/tree/children?layout=servers&limit=200&parentId=${domains.items?.[0]?.uid ?? ""}`);
    const open = () => page.goto(`${stand.url}/webui/dist/e2e/index.html`);
    await step("запуск до дерева", LIMIT.start, open, rows.nth(5));
    await step(
      "дерево: по серверам",
      LIMIT.big,
      () => page.locator("#viewBtn").click(),
      // С номером: «Нераспределённые серверы» — группа, а не сервер
      rows.filter({ hasText: /Сервер \d/ }),
    );
    const camera = rows.filter({ hasText: "Камера" });
    await step("раскрыть сервер", LIMIT.big, () => rows.nth(1).locator(".tw").click(), camera);
    const name = (await camera.first().textContent()) ?? "";
    await step("открыть камеру", LIMIT.click, () => camera.first().click(), main.locator(".cr-cur", { hasText: name }));
    for (const t of ["Подключение", "Видео", "PTZ", "Архив", "Детекторы", "Периферия", "Доступ", "Просмотр"])
      await step(
        `камера: ${t}`,
        LIMIT.click,
        () => tab(t).click(),
        main.locator(".tab.on", { hasText: t }).and(page.locator(":visible")),
      );
    await step("открыть сервер", LIMIT.click, () => rows.nth(1).click(), tab("Службы"));
    await step("сервер: устройства", LIMIT.click, () => tab("Устройства").click(), main.locator("tbody tr"));
    await step(
      "сервер: сортировка",
      LIMIT.click,
      () => main.locator("th .gtbl-th-txt").nth(1).click(),
      main.locator("th.on"),
    );
    // Домен открывается на той же вкладке, что и сервер: уходим с «Устройств», чтобы их чтение замерил свой шаг
    await tab("Службы").click();
    await step("открыть домен", LIMIT.click, () => rows.nth(0).click(), tab("Топология"));
    await step("домен: устройства", LIMIT.click, () => tab("Устройства").click(), main.locator("tbody tr"));
    await step("домен: папки", 1000, () => tab("Папки").click(), main.locator("tbody tr"));
    await step("домен: топология", 1000, () => tab("Топология").click(), main.locator("svg circle, svg rect"));
    for (const s of ["Камеры", "Серверы", "Хранилища", "Оборудование"])
      // Строка внутри домена, а не только нажатая кнопка: пока дерево читается, там серые заготовки
      await step(
        `срез «${s}»`,
        LIMIT.big,
        () => slice(s).click(),
        page.locator("#aside", { has: slice(s).and(page.locator(".on")) }).getByRole("treeitem", { level: 2 }),
      );

    const search = page.getByPlaceholder("Имя, IP, раздел, настройка…");
    await search.click();
    const type = async (text: string) => {
      for (let i = 1; i <= text.length; i++) {
        const from = Date.now();
        await page.keyboard.insertText(text[i - 1] ?? "");
        await expect(search).toHaveValue(text.slice(0, i));
        letters.push(Date.now() - from);
      }
    };
    const found = page.locator("#tree mark, #tree .hl");
    await step("поиск «Камера 0014»", LIMIT.letter * 11 + TYPING + LIMIT.big, () => type("Камера 0014"), found);
    await step("поиск: сбросить", LIMIT.big, () => search.fill(""), rows.nth(5));

    await step(
      "выбор: отметить сервер",
      LIMIT.big,
      () => rows.nth(1).getByRole("checkbox").click(),
      page.locator("#tree .n.mark"),
    );
    await step(
      "выбор: снять",
      LIMIT.click,
      () => page.keyboard.press("Escape"),
      page.locator("#tree:not(:has(.n.mark))"),
    );

    const item = (name: RegExp) => page.getByRole("treeitem", { name }).first();
    const table = main.locator("tbody tr");
    await step("«Права»", LIMIT.click, () => rail("Права").click(), item(/Роли/));
    await step("«Права»: роль", LIMIT.click, () => item(/Оператор/).click(), main.getByRole("tab").first());
    await step("«Права»: пользователи", LIMIT.click, () => item(/Пользователи/).click(), table);
    await step("«Автоматизация»", LIMIT.click, () => rail("Автоматизация").click(), item(/Обзор/));
    await step("«Опции»", LIMIT.click, () => rail("Опции").click(), main.locator(".card"));
    await step("«Экспорт»", LIMIT.click, () => rail("Экспорт").click(), main.getByText("Экспорт").first());
    await step("«Журнал»", LIMIT.big, () => rail("Журнал").click(), main.getByRole("option"));
    await step("назад в «Оборудование»", LIMIT.big, () => rail("Оборудование").click(), rows.nth(5));

    const dialog = page.getByRole("dialog");
    const detectors = page.getByRole("button", { name: /^Детекторы/ }).first();
    await step("все детекторы", 2000, () => detectors.click(), main.locator("tbody tr, .fl-empty"));
    // На large детекторов нет: вторая такая кнопка — в пустом списке
    const add = main.getByRole("button", { name: "Добавить детекторы" }).first();
    await step("мастер детекторов", LIMIT.click, () => add.click(), dialog);
    // В имени вида после названия — его описание
    await dialog.getByRole("radio", { name: /^Движение( |$)/ }).check();
    const next = dialog.getByRole("button", { name: "Далее" });
    await step("мастер детекторов: камеры", LIMIT.big, () => next.click(), dialog.getByRole("checkbox"));
    await page.keyboard.press("Escape");

    // 100 камер домена теряют связь разом, среди них все камеры открытого сервера
    const post = (body: unknown) =>
      fetch(`${stand.url}/test/events`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    const { uid = "" } = (await warm("/units?kind=server&limit=1")).items?.[0] ?? {};
    const link = () => page.goto(`${stand.url}/webui/dist/e2e/index.html?stream#node=${uid}&tab=cams`);
    await step("запуск с открытым сервером", LIMIT.start, link, table.nth(3));
    const camerasOf = async (where: string) => {
      const answer = await fetch(`${stand.url}/units?${where}&kind=camera&limit=200`);
      return ((await answer.json()) as { items: { uid: string; name: string }[] }).items;
    };
    const ofServer = await camerasOf(`serverId=${uid}`);
    const ofDomain = await camerasOf(`domainId=${domains.items?.[0]?.uid ?? ""}`);
    // Состояние камеры видно в дереве: в таблицах «Устройства» такого столбца нет. Ждём строку, которая ещё на связи
    await page.getByRole("treeitem", { selected: true }).locator(".tw").click();
    const online = camera.filter({ hasNot: page.getByRole("img", { name: /^Нет сигнала/ }) });
    const text = (await online.first().textContent()) ?? "";
    const seen = ofServer.find((c) => text.includes(c.name));
    if (!seen) throw new Error(`камеры «${text}» нет на сервере`);
    const others = new Map([...ofServer, ...ofDomain].map((c) => [c.uid, c]));
    others.delete(seen.uid);
    const items = [...[...others.values()].slice(0, 99), seen];
    const lost = page.getByRole("treeitem", { name: new RegExp(`${seen.name}.*Нет сигнала`) });
    const send = () => Promise.all(items.map((x) => post({ type: "device.signal", deviceId: x.uid, online: false })));
    await step(`поток: ${items.length} событий`, LIMIT.stream, send, lost);
  } finally {
    for (const s of steps) {
      const over = s.ms > s.limit || s.stop > LIMIT.stop;
      console.log(
        `${over ? "!" : " "} ${s.name.padEnd(30)} ${String(s.ms).padStart(5)} / ${s.limit} мс, остановка ${Math.round(s.stop)} мс, запросов ${s.requests.length}`,
      );
      if (process.env["CONSOLEM_REQUESTS"]) for (const r of s.requests) console.log(`      ${r}`);
    }
    console.log(`  самая медленная буква ${Math.max(...letters)} / ${LIMIT.letter} мс`);
    stand.stop();
  }
  if (FIXTURE !== "large") return;
  expect(Math.max(...letters)).toBeLessThan(LIMIT.letter);
  expect(steps.filter((s) => s.ms > s.limit || s.stop > LIMIT.stop).map((s) => s.name)).toEqual([]);
});
