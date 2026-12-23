import type { Page } from "@playwright/test";
import { main, target, withRules } from "../app/rules-stand.ts";
import { expect, test } from "../stand.ts";

// «Опции» → облако (профиль vms.cloud/1). Набор demo: Домен 1 подключён, Домен 2 нет, у Домена 3 нет связи с облаком
// (прокси HTTP с паролем), Домен 4 без связи. Стенд: токен с «reject» и «internal», хост на .invalid — отказы; drop. —
// подключён, затем связь пропадает
test.use({ ui: "new" });

const PROXY = "10.20.0.8:3128";
const NOTIFIER = "30000002-0000-4000-8000-000000000000";
const DOMAIN_1 = "10000001-0000-4000-8000-000000000000";
interface Domain {
  uid: string;
  name: string;
  status?: {
    observed?: { cloud?: { state: string; cloudUrl?: string; proxy?: { address?: string; hasPassword?: boolean } } };
  };
}
const domain = async (url: string, name: string) => {
  const { items } = (await (await fetch(`${url}/units?kind=domain`)).json()) as { items: Domain[] };
  const found = items.find((d) => d.name === name);
  if (!found) throw new Error(`нет домена «${name}»`);
  return found;
};
const cloudState = async (url: string, name: string) => (await domain(url, name)).status?.observed?.cloud;

const row = (page: Page, name: string) => page.getByRole("group", { name, exact: true });
const dialog = (page: Page) => page.getByRole("dialog");
const token = (page: Page) => dialog(page).getByLabel("Токен", { exact: true });
const address = (page: Page) => dialog(page).getByLabel("Адрес облака");
const connect = (page: Page) => dialog(page).getByRole("button", { name: "Подключить", exact: true });
async function openWindow(page: Page, name = "Домен 2") {
  await row(page, name).getByRole("button", { name: "Подключить…" }).click();
  await expect(token(page)).toBeFocused();
}
async function send(page: Page, value: string) {
  await token(page).fill(value);
  await connect(page).click();
}
async function unbind(page: Page, name: string) {
  await row(page, name).getByRole("button", { name: "Отключить…" }).click();
  await dialog(page).getByRole("button", { name: "Отключить", exact: true }).click();
}
/** Нигде вне памяти окна: ни в хранилищах браузера, ни в адресе, ни на странице, ни в ответах сервера и журнале. */
async function expectNowhere(page: Page, url: string, uid: string, secrets: string[]) {
  const browser = await page.evaluate<string>(
    "[JSON.stringify(localStorage), JSON.stringify(sessionStorage), location.href, document.body.innerText].join('\\n')",
  );
  const server = await Promise.all(
    [`/units/${uid}`, "/journal?limit=200", "/journal?limit=200&category=audit"].map(async (path) =>
      (await fetch(url + path)).text(),
    ),
  );
  for (const secret of secrets) expect([browser, ...server].join("\n")).not.toContain(secret);
}

test("облако: подключить домен — окно ждёт итог, сервер хранит подключение, токена нигде нет", async ({
  page,
  openApp,
  stand,
}) => {
  const said: string[] = [];
  page.on("console", (m) => said.push(m.text()));
  await openApp("#opt=cloud");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("AxxonNet");
  await expect(row(page, "Домен 1")).toContainText("Подключён");
  await expect(row(page, "Домен 2")).toContainText("Не подключён");
  await expect(row(page, "Домен 3")).toContainText("Нет связи с AxxonNet");
  await expect(row(page, "Домен 3")).toContainText(`Прокси: HTTP ${PROXY}, пользователь cloud`);
  await openWindow(page);
  await expect(connect(page)).toBeDisabled();
  await send(page, "secret-token-7391");
  await expect(dialog(page)).toContainText("Сервер подключает домен к AxxonNet");
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByText("Домен «Домен 2» подключён к AxxonNet")).toBeVisible();
  await expect(row(page, "Домен 2")).toContainText("Подключён");
  expect((await cloudState(stand.url, "Домен 2"))?.state).toBe("connected");
  await expectNowhere(page, stand.url, (await domain(stand.url, "Домен 2")).uid, ["secret-token-7391"]);
  expect(said.join("\n")).not.toContain("secret-token-7391");
});

test("облако: отказ открывает окно снова, причина — у поля", async ({ page, openApp }) => {
  await openApp("#opt=cloud");
  await openWindow(page);
  const height = async () => (await dialog(page).boundingBox())?.height;
  const first = await height();
  await dialog(page).getByLabel("Прокси", { exact: true }).selectOption("http");
  expect(await height(), "окно с прокси").toBe(first);
  await dialog(page).getByLabel("Прокси", { exact: true }).selectOption("none");
  await send(page, "reject-token");
  await expect(dialog(page)).toContainText("Окно можно закрыть");
  expect(await height(), "окно ждёт итог").toBe(first);
  await expect(dialog(page)).toContainText("AxxonNet не принял токен. Возможно, его уже использовали.");
  await expect(token(page)).toBeFocused();
  await expect(token(page)).toHaveValue("reject-token");
  await expect(token(page)).toHaveAccessibleDescription(/не принял токен/);
  expect(await height(), "окно с отказом у токена").toBe(first);

  await address(page).fill("https://cloud.invalid");
  await send(page, "good-token");
  await expect(dialog(page)).toContainText("Сервер не получил ответа от cloud.invalid.");
  await expect(address(page)).toBeFocused();
  expect(await height(), "окно с отказом у адреса").toBe(first);

  await address(page).fill("https://axxonnet.com");
  await send(page, "internal-token");
  await expect(dialog(page)).toContainText("Сервер не смог сохранить настройки подключения.");
  await dialog(page).getByRole("button", { name: "Отмена" }).click();
  await expect(row(page, "Домен 2")).toContainText("Подключить домен ещё раз.");
  await openWindow(page);
  await expect(token(page)).toHaveValue("");
});

test("облако: окно закрыли — подключение идёт, связь пропала — строка говорит это", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("#opt=cloud");
  await openWindow(page);
  await address(page).fill("https://drop.cloud.test");
  await send(page, "closed-window-token");
  await expect(dialog(page)).toContainText("Окно можно закрыть");
  await dialog(page).locator(".cfoot").getByRole("button", { name: "Закрыть" }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expectNowhere(page, stand.url, (await domain(stand.url, "Домен 2")).uid, ["closed-window-token"]);
  await expect(row(page, "Домен 2")).toContainText("Подключён");
  await expect(row(page, "Домен 2")).toContainText("Нет связи с AxxonNet", { timeout: 10_000 });
});

test("облако: подключение можно отменить из строки", async ({ page, openApp, stand }) => {
  await openApp("#opt=cloud");
  await openWindow(page);
  await send(page, "cancel-token");
  await dialog(page).locator(".cfoot").getByRole("button", { name: "Закрыть" }).click();
  await row(page, "Домен 2").getByRole("button", { name: "Отменить подключение" }).click();
  await expect(row(page, "Домен 2")).toContainText("Не подключён");
  expect((await cloudState(stand.url, "Домен 2"))?.state).toBe("disconnected");
});

test("облако: прокси с паролем — пароль не возвращается, новый адрес требует пароль снова", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("#opt=cloud");
  await openWindow(page);
  await dialog(page).getByLabel("Прокси", { exact: true }).selectOption("http");
  await dialog(page).getByLabel("Адрес прокси").fill(PROXY);
  await dialog(page).getByLabel("Имя пользователя").fill("cloud");
  await dialog(page).getByLabel("Пароль", { exact: true }).fill("proxy-secret-5528");
  await send(page, "reject-proxy-token");
  await expect(dialog(page)).toContainText("не принял токен");
  expect((await cloudState(stand.url, "Домен 2"))?.proxy?.hasPassword).toBe(true);
  await dialog(page).getByRole("button", { name: "Отмена" }).click();
  await expectNowhere(page, stand.url, (await domain(stand.url, "Домен 2")).uid, [
    "proxy-secret-5528",
    "reject-proxy-token",
  ]);

  await openWindow(page);
  const password = dialog(page).getByLabel("Пароль", { exact: true });
  await expect(password).toHaveValue("");
  await expect(password).toHaveAttribute("placeholder", "****");
  await dialog(page).getByLabel("Адрес прокси").fill("10.20.0.9:3128");
  await expect(password).toHaveAttribute("placeholder", "");
  await expect(dialog(page)).toContainText("ввести его снова");
  await dialog(page).getByLabel("Адрес прокси").fill(PROXY);
  // Невидимый знак в имени: причина — у поля, команда не уходит
  await dialog(page).getByLabel("Имя пользователя").fill("clo\u202eud");
  await send(page, "good-token");
  await expect(dialog(page)).toContainText("невидимые знаки");
  await expect(dialog(page).getByLabel("Имя пользователя")).toBeFocused();
  await dialog(page).getByLabel("Имя пользователя").fill("cloud");
  // Прежний прокси: пароль не отправляем, сервер берёт сохранённый
  await send(page, "good-token");
  await expect(dialog(page)).toHaveCount(0);
  expect((await cloudState(stand.url, "Домен 2"))?.proxy).toMatchObject({ address: PROXY, hasPassword: true });
});

test("облако: отключить — с вопросом, что перестанет работать", async ({ page, openApp, stand }) => {
  await openApp("#opt=cloud");
  await row(page, "Домен 1").getByRole("button", { name: "Отключить…" }).click();
  await expect(dialog(page)).toContainText("письма оповещателей в режиме «Облачный AxxonNet»");
  await expect(dialog(page)).toContainText("Email-оповещатель, Email — руководство");
  await expect(dialog(page)).toContainText("выбрать в них режим «SMTP сервер»");
  await dialog(page).getByRole("button", { name: "Отмена" }).click();
  expect((await cloudState(stand.url, "Домен 1"))?.state).toBe("connected");
  await unbind(page, "Домен 1");
  await expect(page.getByText("Домен «Домен 1» отключён от AxxonNet")).toBeVisible();
  await expect(row(page, "Домен 1")).toContainText("Не подключён");
  expect((await cloudState(stand.url, "Домен 1"))?.state).toBe("disconnected");
});

test("облако: у домена без связи команды нет — кнопка называет причину", async ({ page, openApp }) => {
  await openApp("#opt=cloud");
  await expect(row(page, "Домен 4")).toContainText("Нет связи с доменом");
  await expect(row(page, "Домен 4")).toContainText("Последнее известное состояние: Подключён");
  await expect(row(page, "Домен 4").getByRole("button", { name: "Отключить…" })).toBeDisabled();
});

test("облако: домен подключили в другой консоли — окно говорит это, а не ошибку сервера", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("#opt=cloud");
  await openWindow(page);
  const { uid } = await domain(stand.url, "Домен 2");
  await fetch(`${stand.url}/units/${uid}/actions/cloud.bind`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ params: { token: "other-console-token" } }),
  });
  await expect.poll(async () => (await cloudState(stand.url, "Домен 2"))?.state).toBe("connected");
  await send(page, "late-token");
  await expect(dialog(page)).toContainText("Домен уже подключён к AxxonNet.");
  await expect(dialog(page).getByRole("button", { name: "Отмена" })).toBeEnabled();
});

test("облако: права на домен нет — кнопки закрыты и называют причину", async ({ page, openApp }) => {
  await page.route(/\/units\?.*implements=core\.domain/, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as { items: object[] };
    const items = body.items.map((u) => ({ ...u, denied: [{ ability: "edit", feature: "SETTINGS_SETUP" }] }));
    await route.fulfill({ response, json: { ...body, items } });
  });
  await openApp("#opt=cloud");
  const button = row(page, "Домен 2").getByRole("button", { name: "Подключить…" });
  await expect(button).toBeDisabled();
  await expect(button).toHaveAttribute("title", /функция роли «Настройки системы»/);
  await expect(row(page, "Домен 1").getByRole("button", { name: "Отключить…" })).toBeDisabled();
});

test("облако: ссылка открывает адрес из поля, не http — ни ссылки, ни подключения", async ({ page, openApp }) => {
  await openApp("#opt=cloud");
  await openWindow(page);
  await address(page).fill("https://cloud.example.test:8443/portal");
  const link = dialog(page).getByRole("link", { name: "Открыть cloud.example.test:8443" });
  await expect(link).toHaveAttribute("href", "https://cloud.example.test:8443/portal");
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  await expect(link).toHaveAttribute("target", "_blank");
  await address(page).fill("javascript:alert(1)");
  await expect(dialog(page).getByRole("link")).toHaveCount(0);
  await send(page, "any-token");
  await expect(dialog(page)).toContainText("начинается с http:// или https://");
  await expect(address(page)).toBeFocused();
});

test("облако: без подключения карточка оповещателя и правило предупреждают о письмах", async ({
  page,
  openApp,
  stand,
}) => {
  const WARN =
    "Домен «Домен 1» не подключён к AxxonNet, поэтому письма не уйдут. Подключить домен или выбрать режим «SMTP сервер».";
  await openApp(`#node=${NOTIFIER}`);
  await expect(page.getByRole("region", { name: "SMTP" })).toBeVisible();
  await expect(page.getByText(WARN)).toHaveCount(0);
  await page.goto(`${stand.url}/webui/dist/e2e/index.html#opt=cloud`);
  await unbind(page, "Домен 1");
  await expect(row(page, "Домен 1")).toContainText("Не подключён");
  await page.goto(`${stand.url}/webui/dist/e2e/index.html#node=${NOTIFIER}`);
  await expect(page.getByText(WARN)).toBeVisible();
  const name = "Облако: письмо";
  const onDomain = {
    source: "unit",
    kinds: ["camera"],
    event: "motion",
    target: target([{ uid: DOMAIN_1, area: "domain" }]),
    match: {},
  };
  const mail = { source: "ntf", action: "email", to: "", subject: "" };
  await withRules(page, stand.url, [{ name, enabled: false, triggers: [onDomain], steps: [mail] }], name);
  await expect(
    main(page).getByText(
      "Письмо не уйдёт: оповещатель «Email-оповещатель» работает через AxxonNet, а домен «Домен 1» к нему не подключён. Подключить домен или выбрать в оповещателе режим «SMTP сервер».",
    ),
  ).toBeVisible();
  await main(page).getByRole("button", { name: "Открыть страницу «AxxonNet»" }).click();
  await expect(row(page, "Домен 1")).toBeVisible();
});

test("облако: набор Интеллект X называет своё облако", async ({ page, openApp }) => {
  await openApp("#opt=cloud", "intellect-x");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("ITV Cloud");
  await expect(page.locator(".cld-page")).not.toContainText("AxxonNet");
});
