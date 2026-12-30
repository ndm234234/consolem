import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Окно входа в несколько доменов на путях контракта 0.100.0. Ответы доменов задаёт таблица стенда (api/server.js,
// SIGNIN_STAND). Состояние окна — домены, которые помнит браузер, и вход с верным или неверным паролем
test.use({ ui: "new" });

const HQ = "10.0.11.30";
const status = async (url: string, path: string) => (await fetch(`${url}${path}`)).status;
const signIn = async (url: string, password: string) => {
  const res = await fetch(`${url}/signin`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ login: "root", password, domains: [{ address: HQ }] }),
  });
  return ((await res.json()) as { domains: { outcome: string }[] }).domains.map((d) => d.outcome);
};
const NAMES: Record<string, string> = {
  [HQ]: "Центральный офис",
  "10.0.11.34": "Склад Подольск",
  "kzn.vms.local": "Филиал Казань",
  "10.20.4.11:20109": "Распределительный центр Санкт-Петербург — Шушары, корпус 2",
  "ekb-vms01.corp.local": "Филиал Екатеринбург",
  "10.40.0.7": "Новосибирск — стоянка грузовиков",
  "archive.vms.local:20111": "Архив видео (только чтение)",
  "10.0.21.5": "Москва — бизнес-центр «Северный»",
  "tula-vms.corp.local": "Тула — склад готовой продукции",
  "10.60.1.12": "Ростов-на-Дону — офис продаж",
  "10.70.3.2:20109": "Калининград — порт, терминал 3",
  "lab.vms.local": "Тестовый стенд",
};
const ALL = Object.keys(NAMES);
const THREE = ALL.slice(0, 3);
const GOOD = "Stand-2026";
const BAD = "wrong-password";
/** Домены в памяти браузера и пароль, с которым окно сразу входит; нет пароля — окно ждёт человека. */
const STATES = {
  start: { known: THREE },
  first: { known: [] },
  one: { known: [HQ] },
  many: { known: ALL },
  partial: { known: ALL.slice(0, 6), password: GOOD },
  wrong: { known: THREE, password: BAD },
  wrong1: { known: [HQ], password: BAD },
  twofa: { known: [HQ, "10.0.21.5", "10.70.3.2:20109"], password: GOOD },
  twofa1: { known: ["10.0.21.5"], password: GOOD },
  password: { known: [HQ, "10.0.11.34", "tula-vms.corp.local"], password: GOOD },
  supervisor: { known: [HQ, "10.0.11.34", "10.60.1.12"], password: GOOD },
} satisfies Record<string, { known: string[]; password?: string }>;
/** Браузер помнит эти домены с прошлых входов: первые три — и последний вход. */
async function remember(page: Page, url: string, known: string[]) {
  const list = known.map((address, i) => ({
    address,
    name: NAMES[address],
    ...(i < 3 && { lastIn: { at: new Date(Date.now() - (i + 1) * 864e5).toISOString(), login: "root" } }),
  }));
  // Память браузера — у адреса стенда: страница нужна любая, лишь бы не консоль
  await page.goto(`${url}/webui/dist/e2e/config.json`);
  await page.evaluate((value) => {
    localStorage.setItem("consolem.login.domains", value);
  }, JSON.stringify(list));
}
async function enter(page: Page, password = GOOD) {
  await page.getByLabel("Логин", { exact: true }).fill("root");
  await page.getByLabel("Пароль", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Войти", exact: true }).click();
}
/**
 * Открыть окно входа. openApp здесь лишний: он 5 с ждёт сдвигов консоли, которых у окна нет. Стенд сброшен до теста (fresh);
 * нарушения CSP ловит первый сценарий — он открывает окно через openApp.
 * Сценарий держит файл кода — until: "commit": WebKit считает этот файл частью страницы, и события load до него не будет.
 */
async function openLogin(page: Page, url: string, state: keyof typeof STATES, until: "load" | "commit" = "load") {
  const { known, password }: { known: string[]; password?: string } = STATES[state];
  await remember(page, url, known);
  await page.goto(`${url}/webui/dist/e2e/index.html?login`, { waitUntil: until });
  if (password) await enter(page, password);
}
const row = (page: Page, name: string) => page.getByRole("listitem").filter({ hasText: name });
const ENDED_TEXT = "Сессия закончилась. Войти снова, чтобы продолжить.";
const inConsole = (page: Page) => expect(page.getByRole("button", { name: /root/ })).toBeVisible();

test("Ответ каждого домена — в его строке; свой логин и пароль домена; консоль открывается с сессией", async ({
  page,
  openApp,
  stand,
}) => {
  await remember(page, stand.url, STATES.partial.known);
  await openApp("?login");
  await enter(page);
  await expect(row(page, "Центральный офис")).toContainText("Вход выполнен");
  await expect(row(page, "Склад Подольск")).toContainText("Вход выполнен");
  await expect(row(page, "Филиал Казань")).toContainText("Отказ");
  await expect(row(page, "Санкт-Петербург")).toContainText("Нет ответа");
  await expect(row(page, "Филиал Екатеринбург")).toContainText("Заблокирован");
  await expect(row(page, "Новосибирск")).toContainText("Вход закрыт");
  await expect(page.getByText("Вход: 2 из 6")).toBeVisible();
  // У Казани своя пара: «Другой логин и пароль» входит только в этот домен
  const kzn = row(page, "Филиал Казань");
  await kzn.getByRole("button", { name: "Другой логин и пароль…" }).click();
  await kzn.getByLabel("Логин", { exact: true }).fill("kzn.admin");
  // Enter в своей паре входит только в этот домен, а не открывает консоль
  await kzn.getByLabel("Пароль", { exact: true }).fill("Kazan-2026");
  await kzn.getByLabel("Пароль", { exact: true }).press("Enter");
  await expect(kzn).toContainText("Вход выполнен");
  await expect(page.getByText("Вход: 3 из 6")).toBeVisible();
  await page.getByRole("button", { name: "Открыть консоль: 3 домена" }).click();
  await inConsole(page);
  expect(await status(stand.url, "/me")).toBe(200);
});

test("Код 2FA — в строке домена: неверный код виден у своего домена, верные коды открывают консоль", async ({
  page,
  stand,
}) => {
  await openLogin(page, stand.url, "twofa");
  await expect(page.getByRole("heading", { name: "Код подтверждения" })).toBeVisible();
  await page.getByLabel(/^Код домена «Москва/).fill("123456");
  await page.getByLabel(/^Код домена «Калининград/).fill("111111");
  await page.getByRole("button", { name: "Подтвердить" }).click();
  await expect(row(page, "Москва")).toContainText("Вход выполнен");
  await expect(row(page, "Калининград")).toContainText("Неверный код");
  await page.getByLabel(/^Код домена «Калининград/).fill("246810");
  await page.getByRole("button", { name: "Подтвердить" }).click();
  await inConsole(page);
});

test("Срок пароля кончился: правила домена до отправки, новый пароль — во всех отмеченных доменах", async ({
  page,
  stand,
}) => {
  await openLogin(page, stand.url, "password");
  await expect(page.getByRole("heading", { name: "Новый пароль" })).toBeVisible();
  await expect(row(page, "Тула")).toContainText("Срок пароля закончился");
  await page.getByLabel("Новый пароль", { exact: true }).fill("abc");
  await page.getByRole("button", { name: "Сменить пароль и войти" }).click();
  await expect(page.getByText("не короче 8 знаков")).toBeVisible();
  await page.getByLabel("Новый пароль", { exact: true }).fill("Fresh-Pass-2027");
  await page.getByLabel("Пароль ещё раз", { exact: true }).fill("Fresh-Pass-2027");
  await page.getByRole("button", { name: "Сменить пароль и войти" }).click();
  await inConsole(page);
  // Сервер принял новый пароль: прежний больше не подходит
  expect(await signIn(stand.url, "Stand-2026")).toEqual(["wrong"]);
  expect(await signIn(stand.url, "Fresh-Pass-2027")).toEqual(["done"]);
});

test("Подтверждение вторым человеком: тот же человек не подтверждает, другой — подтверждает", async ({
  page,
  stand,
}) => {
  await openLogin(page, stand.url, "supervisor");
  await expect(row(page, "Ростов-на-Дону")).toContainText("Ждёт подтверждения");
  await page.getByLabel("Логин того, кто подтверждает").fill("root");
  await page.getByLabel("Пароль того, кто подтверждает", { exact: true }).fill("Stand-2026");
  await page.getByRole("button", { name: "Подтвердить вход" }).click();
  await expect(page.getByText("Этот человек не может подтвердить вход.", { exact: false })).toBeVisible();
  await page.getByLabel("Логин того, кто подтверждает").fill("supervisor");
  await page.getByLabel("Пароль того, кто подтверждает", { exact: true }).fill("supervisor");
  await page.getByRole("button", { name: "Подтвердить вход" }).click();
  await inConsole(page);
});

test("Выйти: сессии нет, окно входа; первый вход по адресу возвращает сессию, браузер помнит домен", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("");
  await page.getByRole("button", { name: /root/ }).click();
  await page.getByRole("button", { name: "Выйти" }).click();
  await expect(page.getByRole("button", { name: "Войти" })).toBeVisible();
  expect(await status(stand.url, "/me")).toBe(401);
  await page.getByLabel("Адрес сервера домена").fill(HQ);
  await page.getByLabel("Логин", { exact: true }).fill("root");
  await page.getByLabel("Пароль", { exact: true }).fill("Stand-2026");
  await page.getByRole("button", { name: "Войти" }).click();
  await inConsole(page);
  expect(await status(stand.url, "/me")).toBe(200);
  // Следующее окно входа помнит домен и его имя
  await page.getByRole("button", { name: /root/ }).click();
  await page.getByRole("button", { name: "Выйти" }).click();
  await expect(row(page, "Центральный офис")).toContainText(HQ);
});

test("После входа «Назад» не возвращает окно с паролем; окно из памяти браузера читается заново", async ({
  page,
  stand,
}) => {
  await remember(page, stand.url, STATES.one.known);
  await page.goto("about:blank");
  await page.goto(`${stand.url}/webui/dist/e2e/index.html?login`);
  const password = page.getByLabel("Пароль", { exact: true });
  await password.fill(GOOD);
  // Так браузер возвращает страницу, которую держал в памяти
  await page.evaluate("dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))");
  await expect(password).toHaveValue("");
  await enter(page);
  await inConsole(page);
  await page.goBack();
  await expect(page).toHaveURL("about:blank");
});

test("Выйти: сервер не закрыл сессию — консоль остаётся и говорит об этом", async ({ page, openApp, stand }) => {
  await openApp("");
  await page.route("**/session", (route) =>
    route.request().method() === "DELETE"
      ? route.fulfill({
          status: 503,
          contentType: "application/problem+json",
          body: JSON.stringify({ code: "UNAVAILABLE", message: "stand" }),
        })
      : route.continue(),
  );
  await page.getByRole("button", { name: /root/ }).click();
  await page.getByRole("button", { name: "Выйти" }).click();
  await expect(page.getByText("Консоль не вышла: сервер не закрыл сессию.", { exact: false })).toBeVisible();
  await inConsole(page);
  expect(await status(stand.url, "/me")).toBe(200);
});

test("Сессия кончилась посреди работы: запрос с ответом 401 ведёт в окно входа со строкой о конце сессии", async ({
  page,
  stand,
}) => {
  // Казань стенда ждёт свой пароль: консоль открывается с двумя доменами из трёх
  await openLogin(page, stand.url, "start");
  await page.getByLabel("Логин", { exact: true }).fill("root");
  await page.getByLabel("Пароль", { exact: true }).fill("Stand-2026");
  await page.getByRole("button", { name: "Войти" }).click();
  await page.getByRole("button", { name: "Открыть консоль: 2 домена" }).click();
  await inConsole(page);
  await fetch(`${stand.url}/session`, { method: "DELETE" });
  // Следующий запрос консоли получает 401. Запрос, который консоль ещё не закончила, мог увести её раньше клика
  await page
    .getByRole("tab", { name: "Журнал" })
    .click({ timeout: 1000 })
    .catch(() => undefined);
  await expect(page.getByText(ENDED_TEXT)).toBeVisible();
  await expect(page.getByLabel("Логин", { exact: true })).toHaveValue("root");
});

test("Сессии нет уже при запуске: окно входа, а не «Сервер не ответил»", async ({ page, stand }) => {
  await openLogin(page, stand.url, "one");
  await page.getByLabel("Логин", { exact: true }).fill("root");
  await page.getByLabel("Пароль", { exact: true }).fill("Stand-2026");
  await page.getByRole("button", { name: "Войти" }).click();
  await inConsole(page);
  await fetch(`${stand.url}/session`, { method: "DELETE" });
  // Консоль открывают снова в новой вкладке, сессии нет: запуск получает 401. Браузер помнит вход — строка о конце сессии
  const again = await page.context().newPage();
  await again.goto(`${stand.url}/webui/dist/e2e/index.html`);
  await expect(again).toHaveURL(/[?&]login=ended/);
  await expect(again.getByText(ENDED_TEXT)).toBeVisible();
  await expect(again.getByText(/Сервер не ответил/)).toHaveCount(0);
});

const card = (page: Page) => page.getByRole("form", { name: "Конфигуратор" });
const WRONG = "Неверный логин или пароль.";
/** Домены отвечают на вход так, как стенд не умеет; остальные поля ответа — настоящие. */
const answerSignIn = (page: Page, answer: (i: number) => object) =>
  page.route("**/signin", async (route) => {
    if (route.request().method() !== "POST") {
      await route.continue();
      return;
    }
    const response = await route.fetch();
    const attempt = (await response.json()) as { domains: { address: string }[] };
    const domains = attempt.domains.map(({ address }, i) => ({ address, ...answer(i) }));
    await route.fulfill({ response, json: { ...attempt, session: false, domains } });
  });

/** Держать запрос, пока не отпустят. */
async function hold(page: Page, url: string | RegExp, method = "GET") {
  let release: () => void = () => undefined;
  const held = new Promise<void>((ok) => (release = ok));
  await page.route(url, async (route) => {
    if (route.request().method() === method) await held;
    await route.fallback();
  });
  return release;
}
const field = (page: Page, name: string) => page.getByLabel(name, { exact: true });
/** Поля, кнопка, язык и тема — то, без чего не войти. */
const controls = (page: Page) => [
  page.getByLabel("Язык"),
  page.getByRole("button", { name: "Сменить тему" }),
  field(page, "Логин"),
  field(page, "Пароль"),
  page.getByRole("button", { name: "Войти", exact: true }),
];

test("Окно входа одного размера и по центру во всех состояниях; кнопка, язык и тема видны", async ({ page, stand }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const same = async (state: string) => {
    const box = await card(page).boundingBox();
    expect(box && { ...box, x: Math.round(box.x), y: Math.round(box.y) }, state).toEqual({
      x: 200,
      y: 120,
      width: 880,
      height: 560,
    });
    await expect(card(page).locator("button[type=submit]"), state).toBeInViewport({ ratio: 1 });
    await expect(page.getByLabel("Язык"), state).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("button", { name: "Сменить тему" }), state).toBeInViewport({ ratio: 1 });
  };
  // Состояние → то, что видно, когда ответы доменов пришли
  const states: [state: keyof typeof STATES, ready: string][] = [
    ["start", "Отмечено 3 из 3"],
    ["first", "Адрес сервера домена"],
    ["one", "Доступен"],
    ["many", "Отмечено 12 из 12"],
    ["wrong", "Вход: 0 из 3"],
    ["wrong1", WRONG],
    ["partial", "Вход: 2 из 6"],
    ["twofa", "Код подтверждения"],
    ["twofa1", "Код подтверждения"],
    ["password", "Где сменить пароль"],
    ["supervisor", "Подтверждение входа"],
  ];
  for (const [state, ready] of states) {
    await openLogin(page, stand.url, state);
    await expect(page.getByText(ready).first(), state).toBeVisible();
    await same(state);
  }
  await page.goto(`${stand.url}/webui/dist/e2e/index.html?login=ended`);
  await expect(page.getByText(ENDED_TEXT)).toBeVisible();
  await same("ended");
  const answer = await hold(page, "**/signin", "POST");
  await openLogin(page, stand.url, "start");
  await enter(page);
  await expect(page.getByText("Подключение…")).toHaveCount(3);
  await same("busy");
  answer();
});

test("Двенадцать доменов: прокручивается только список, до последнего домена можно дойти", async ({ page, stand }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openLogin(page, stand.url, "many");
  await expect(page.getByText("Отмечено 12 из 12")).toBeVisible();
  const last = page.getByRole("listitem").last();
  await expect(last).not.toBeInViewport();
  const before = await card(page).boundingBox();
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport({ ratio: 1 });
  expect(await card(page).boundingBox()).toEqual(before);
  for (const it of controls(page)) await expect(it).toBeInViewport({ ratio: 1 });
});

test("Низкий и узкий экран: окно меньше, поля и кнопка видны; масштаб 200–400 % — страница прокручивается, до них можно дойти", async ({
  page,
  stand,
}) => {
  const sizes: [width: number, height: number, whole: boolean][] = [
    [1280, 480, true],
    [768, 1024, true],
    [375, 812, true],
    [640, 400, false],
    [320, 256, false],
  ];
  for (const [width, height, whole] of sizes) {
    await page.setViewportSize({ width, height });
    await openLogin(page, stand.url, "many");
    await expect(page.getByText("Отмечено 12 из 12")).toBeVisible();
    const size = `${String(width)}×${String(height)}`;
    for (const it of controls(page)) {
      // Место до прокрутки: за край окна по ширине ничего не уходит
      const box = await it.boundingBox();
      expect(box && box.x >= 0 && box.x + box.width <= width, size).toBe(true);
      if (!whole) await it.scrollIntoViewIfNeeded();
      await expect(it, size).toBeInViewport({ ratio: 1 });
    }
  }
});

test("Одна колонка: Tab идёт так, как стоят части окна, — пароль, домены, кнопка", async ({ page, stand }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openLogin(page, stand.url, "start");
  await expect(page.getByText("Доступен")).toHaveCount(3);
  const place = async (it: ReturnType<typeof field>) => (await it.boundingBox())?.y ?? 0;
  const submit = page.getByRole("button", { name: "Войти", exact: true });
  const first = page.getByRole("checkbox", { name: /Центральный офис/ });
  expect(await place(first)).toBeGreaterThan(await place(field(page, "Пароль")));
  expect(await place(submit)).toBeGreaterThan(await place(first));
  await field(page, "Пароль").focus();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: /Показать пароль/ })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(first).toBeFocused();
});

test("Все домены отказали по одной причине: она один раз под паролем, в строках — «Отказ»", async ({ page, stand }) => {
  await openLogin(page, stand.url, "wrong");
  await expect(page.getByText("Вход: 0 из 3")).toBeVisible();
  await expect(page.getByText(WRONG, { exact: false })).toHaveCount(1);
  await expect(page.getByRole("listitem").filter({ hasText: "Отказ" })).toHaveCount(3);
  await expect(page.getByRole("list").getByText(WRONG, { exact: false })).toHaveCount(0);
  await expect(page.getByLabel("Логин", { exact: true })).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByLabel("Пароль", { exact: true })).toHaveAttribute("aria-invalid", "true");
});

test("Попыток осталось разное число: причина одна, число — в строке своего домена", async ({ page, stand }) => {
  await answerSignIn(page, (i) => ({ outcome: "wrong", attemptsLeft: 4 - i, lockMinutes: 15 }));
  await openLogin(page, stand.url, "start");
  await enter(page);
  await expect(page.getByText(WRONG, { exact: false })).toHaveCount(1);
  await expect(row(page, "Центральный офис")).toContainText("Осталось попыток: 4.");
  await expect(row(page, "Склад Подольск")).toContainText("Осталось попыток: 3.");
  await expect(row(page, "Филиал Казань")).toContainText("Осталось попыток: 2.");
});

test("Сервер не назвал время открытия: окно говорит «время неизвестно» и кто может помочь", async ({ page, stand }) => {
  await answerSignIn(page, (i) => ({ outcome: (["locked", "schedule", "wrong"] as const)[i] }));
  await openLogin(page, stand.url, "start");
  await enter(page);
  await expect(row(page, "Центральный офис")).toContainText(
    "Время открытия неизвестно. Открыть вход может администратор домена.",
  );
  await expect(row(page, "Склад Подольск")).toContainText(
    "Время открытия неизвестно. Изменить расписание может администратор домена.",
  );
  await expect(row(page, "Филиал Казань")).toContainText(WRONG);
});

test("Проверка доступности: не больше domainsMax адресов в запросе; отмечено больше — вход не уходит", async ({
  page,
  stand,
}) => {
  const asked: string[][] = [];
  let signIns = 0;
  page.on("request", (r) => {
    if (r.method() !== "POST") return;
    const path = new URL(r.url()).pathname;
    if (path.endsWith("/signin/probe")) asked.push((r.postDataJSON() as { addresses: string[] }).addresses);
    if (path.endsWith("/signin")) signIns += 1;
  });
  await page.route("**/signin", async (route) => {
    if (route.request().method() !== "GET") {
      await route.continue();
      return;
    }
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...((await response.json()) as object), domainsMax: 2 } });
  });
  await openLogin(page, stand.url, "start");
  await expect(page.getByText("Доступен")).toHaveCount(3);
  expect(asked.map((a) => a.length).sort()).toEqual([1, 2]);
  expect(asked.flat().sort()).toEqual([HQ, "10.0.11.34", "kzn.vms.local"].sort());
  await enter(page);
  await expect(page.getByText("Отметить не больше 2 доменов.")).toBeVisible();
  expect(signIns).toBe(0);
});

test("Окно на экране раньше ответа сервера: рамка окна вместо каркаса консоли, экраны консоли не загружены", async ({
  page,
  stand,
}) => {
  const files: string[] = [];
  page.on("request", (r) => files.push(new URL(r.url()).pathname.split("/").at(-1) ?? ""));
  const code = await hold(page, /\/LoginApp-[^/]*\.js$/);
  const server = await hold(page, "**/signin");
  await openLogin(page, stand.url, "start", "commit");
  // Кода окна ещё нет: видна его рамка, каркаса консоли нет
  await expect(page.locator(".bl-card")).toBeVisible();
  await expect(page.locator(".bf")).toBeHidden();
  const frame = await page.locator(".bl-card").boundingBox();
  code();
  // Сервер ещё не ответил: окно на том же месте, в поля можно писать
  await expect(card(page)).toBeVisible();
  expect(await card(page).boundingBox()).toEqual(frame);
  await field(page, "Логин").fill("root");
  server();
  await expect(page.getByText("Доступен")).toHaveCount(3);
  await expect(field(page, "Логин")).toHaveValue("root");
  expect(files.filter((f) => /^(App|\w+Card|\w+Page|\w+Wizard)-/.test(f))).toEqual([]);
});

test("Встроенный сервер грузится под окном: в поля можно писать до него, первый запрос его ждёт", async ({
  page,
  stand,
}) => {
  await page.route("**/config.json", (route) => route.fulfill({ json: { demo: true } }));
  const server = await hold(page, /\/demo\/server\.js/);
  await openLogin(page, stand.url, "start", "commit");
  await enter(page);
  await expect(page.getByText("Подключение…")).toHaveCount(3);
  server();
  await expect(page.getByText("Вход: 2 из 3")).toBeVisible();
});

test("Запуск не удался: окно входа говорит почему", async ({ page, stand }) => {
  await page.route("**/config.json", (route) => route.fulfill({ body: "{", contentType: "application/json" }));
  await openLogin(page, stand.url, "start");
  await expect(page.getByText("Файл настроек", { exact: false })).toBeVisible();
  await expect(card(page)).toHaveCount(0);
});

// Своя страница: WebKit берёт файл, который эта страница уже грузила, из памяти, и запроса нет
test("Код окна входа не загрузился: одно сообщение и кнопка вместо окна", async ({ page, stand }) => {
  await page.route(/\/LoginApp-[^/]*\.js$/, (route) => route.abort());
  await openLogin(page, stand.url, "start");
  await expect(page.getByRole("alert")).toContainText("Консоль не загрузилась");
  await expect(card(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Обновить страницу" })).toBeVisible();
});

test("Домен не ответил: «Начать вход заново» возвращает правку адреса, логин и пароль остаются", async ({
  page,
  stand,
}) => {
  await openLogin(page, stand.url, "first");
  await expect(field(page, "Адрес сервера домена")).toBeFocused();
  await field(page, "Адрес сервера домена").fill("typo.invalid");
  await page.keyboard.press("Enter");
  // Адрес стал строкой списка: фокус в первом пустом поле
  await expect(field(page, "Логин")).toBeFocused();
  await field(page, "Логин").fill("root");
  await page.keyboard.press("Enter");
  await expect(field(page, "Пароль")).toBeFocused();
  await field(page, "Пароль").fill("Stand-2026");
  await page.keyboard.press("Enter");
  // Ответ единственного домена читалка говорит сама
  await expect(page.getByRole("status").filter({ hasText: "Сервер не ответил." })).toHaveCount(1);
  await page.getByRole("button", { name: "Начать вход заново" }).click();
  await page.getByRole("button", { name: "Изменить адрес" }).click();
  await field(page, "Адрес сервера домена").fill(HQ);
  await page.getByRole("button", { name: "Сохранить" }).click();
  await page.getByRole("button", { name: "Войти", exact: true }).click();
  await inConsole(page);
});

test("Адрес после отказа — сразу в окне: «Войти» берёт новый адрес и без «Сохранить»", async ({ page, stand }) => {
  // Чужой сервер ответил «неверная пара»: адрес тоже можно исправить
  await openLogin(page, stand.url, "wrong1");
  await expect(page.getByText(WRONG)).toBeVisible();
  await expect(page.getByRole("button", { name: "Изменить адрес" })).toBeVisible();

  await openLogin(page, stand.url, "first");
  await enter(page);
  await field(page, "Адрес сервера домена").fill("typo.invalid");
  await page.getByRole("button", { name: "Войти", exact: true }).click();
  await expect(page.getByText("Сервер не ответил.").first()).toBeVisible();
  const change = page.getByRole("button", { name: "Изменить адрес" });
  await change.click();
  const address = field(page, "Адрес сервера домена");
  await expect(address).toHaveValue("typo.invalid");
  await page.keyboard.press("Escape");
  await expect(change).toBeFocused();
  await change.click();
  await address.fill(HQ);
  await page.getByRole("button", { name: "Войти", exact: true }).click();
  await inConsole(page);
});

test("Адрес в строке списка: поле под строкой, повтор адреса не сохраняется, вход идёт заново во все домены", async ({
  page,
  stand,
}) => {
  await openLogin(page, stand.url, "partial");
  await expect(page.getByText("Вход: 2 из 6")).toBeVisible();
  const change = (it: ReturnType<typeof row>) => it.getByRole("button", { name: "Изменить адрес" });
  // Домен вошёл — его адрес не меняют
  await expect(change(row(page, "Центральный офис"))).toHaveCount(0);
  const silent = row(page, "Распределительный центр");
  await change(silent).click();
  const address = silent.getByLabel("Новый адрес сервера");
  await expect(address).toBeFocused();
  await expect(address).toHaveValue("10.20.4.11:20109");
  await page.keyboard.press("Escape");
  await expect(change(silent)).toBeFocused();
  await page.keyboard.press("Enter");
  await address.fill(` ${HQ} `);
  await page.keyboard.press("Enter");
  await expect(silent.getByRole("alert")).toHaveText("Этот адрес уже есть в списке.");
  await address.fill("10.0.11.35");
  await page.keyboard.press("Enter");
  // Прежние ответы — о прежнем списке: окно ждёт нового входа, пара остаётся
  const submit = page.getByRole("button", { name: "Войти", exact: true });
  await expect(submit).toBeFocused();
  await expect(page.getByText("Отмечено 6 из 6")).toBeVisible();
  await expect(page.getByText("Вход выполнен")).toHaveCount(0);
  await expect(row(page, "10.0.11.35")).toContainText("Имя домена — после входа");
  const sent = page.waitForRequest((r) => r.url().endsWith("/signin") && r.method() === "POST");
  await page.keyboard.press("Enter");
  const { domains } = (await sent).postDataJSON() as { domains: { address: string }[] };
  expect(domains).toHaveLength(6);
  expect(domains.map((d) => d.address)).toContain("10.0.11.35");
  expect(domains.map((d) => d.address)).not.toContain("10.20.4.11:20109");
});

test("Пока домен отвечает на «Повторить», адрес не сохранить: ответ не потеряет правку", async ({ page, stand }) => {
  await openLogin(page, stand.url, "partial");
  const silent = row(page, "Распределительный центр");
  const other = row(page, "Филиал Екатеринбург");
  await other.getByRole("button", { name: "Изменить адрес" }).click();
  await other.getByLabel("Новый адрес сервера").fill("10.0.11.36");
  const answer = await hold(page, "**/signin/*/steps", "POST");
  await silent.getByRole("button", { name: "Повторить" }).click();
  await expect(silent.getByText("Подключение…")).toBeVisible();
  await expect(other.getByRole("button", { name: "Сохранить" })).toBeDisabled();
  await expect(silent.getByRole("button", { name: "Изменить адрес" })).toBeDisabled();
  answer();
  await expect(other.getByRole("button", { name: "Сохранить" })).toBeEnabled();
  await expect(other.getByLabel("Новый адрес сервера")).toHaveValue("10.0.11.36");
});

test("Второй вход после отказа: поля и кнопка заняты, пока сервер не ответит; итог читалка слышит снова", async ({
  page,
  stand,
}) => {
  await openLogin(page, stand.url, "wrong");
  const said = page.getByRole("status").filter({ hasText: "Консоль вошла в домены: 0 из 3" });
  await expect(said).toHaveCount(1);
  const answer = await hold(page, "**/signin", "POST");
  await field(page, "Пароль").fill("wrong-again");
  await page.getByRole("button", { name: "Войти", exact: true }).click();
  await expect(page.getByText("Подключение…")).toHaveCount(3);
  await expect(field(page, "Пароль")).toHaveAttribute("readonly", "");
  await expect(page.getByRole("button", { name: "Войти", exact: true })).toHaveAttribute("aria-busy", "true");
  await expect(said).toHaveCount(0);
  answer();
  await expect(said).toHaveCount(1);
  await expect(field(page, "Пароль")).not.toHaveAttribute("readonly", "");
  await expect(field(page, "Пароль")).toHaveAccessibleDescription(new RegExp(WRONG));
});

test("Незнакомый ответ на проверку доступности — «Нет ответа», а не «Доступен»", async ({ page, stand }) => {
  await page.route("**/signin/probe", async (route) => {
    const response = await route.fetch();
    const { items } = (await response.json()) as { items: object[] };
    await route.fulfill({ response, json: { items: items.map((x) => ({ ...x, state: "degraded" })) } });
  });
  await openLogin(page, stand.url, "start");
  await expect(page.getByText("Нет ответа")).toHaveCount(3);
  await expect(page.getByText("Доступен")).toHaveCount(0);
});

test("Язык и тема — в шапке: языки названы на них самих, выбор меняет окно сразу и сохраняет введённое", async ({
  page,
  stand,
}) => {
  await openLogin(page, stand.url, "start");
  // Имя окна тоже меняется с языком: форма на странице одна
  const header = page.getByRole("form").locator("header");
  const language = header.getByLabel("Язык");
  await expect(language.locator("option", { hasText: "Русский" })).toHaveAttribute("lang", "ru");
  await expect(language.locator("option", { hasText: "English" })).toHaveAttribute("lang", "en");
  await page.getByLabel("Логин", { exact: true }).fill("root");
  await language.selectOption("en");
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByLabel("Login", { exact: true })).toHaveValue("root");
  const theme = await page.locator("html").getAttribute("data-theme");
  await header.getByRole("button").click();
  await expect(page.locator("html")).not.toHaveAttribute("data-theme", theme ?? "");
});

test("Язык, строк которого нет в коде окна: окно ждёт словарь на прежнем языке, введённое остаётся", async ({
  page,
  stand,
}) => {
  await openLogin(page, stand.url, "start");
  await field(page, "Логин").fill("root");
  await page.getByLabel("Язык").selectOption("ar-XB");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("input[autocomplete=username]")).toHaveValue("root");
});
