import { createHmac } from "node:crypto";
import type { Page } from "@playwright/test";
import { expect, pasted, test } from "../stand.ts";

// 2FA Google Authenticator: F330, F331, F332
test.use({ ui: "new" });

const json = async (url: string, body?: object) => {
  const res = await fetch(
    url,
    body && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) },
  );
  if (!res.ok) throw new Error(`${url}: ${res.status} ${await res.text()}`);
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as unknown;
};
/** Часы стенда: сброс их не возвращает, и другой тест мог их сдвинуть. */
const clockOf = async (url: string) =>
  Date.parse(((await json(`${url}/test/clock`, { advanceSec: 0 })) as { now: string }).now);
/** Код приложения для ключа: RFC 6238 — SHA1, 6 цифр, 30 секунд. */
async function codeOf(url: string, key: string): Promise<string> {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = Array.from(key, (c) => alphabet.indexOf(c).toString(2).padStart(5, "0")).join("");
  const bytes = Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
  const step = Buffer.alloc(8);
  step.writeBigUInt64BE(BigInt(Math.floor((await clockOf(url)) / 30000)));
  const hash = createHmac("sha1", bytes).update(step).digest();
  const at = (hash.at(-1) ?? 0) & 15;
  return String((hash.readUInt32BE(at) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}
const wrongFor = async (url: string, key: string) =>
  String((Number(await codeOf(url, key)) + 500_000) % 1_000_000).padStart(6, "0");
const ENABLE = "/access/two-factor/enable";
// Ключ guard2 в наборе demo
const GUARD2_KEY = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";

const byCode = async (url: string, login: string) => {
  const { items } = (await json(`${url}/access/users?limit=1000`)) as {
    items: { login: string; twoFactorEnabled: boolean }[];
  };
  return items.find((u) => u.login === login)?.twoFactorEnabled;
};
const dialog = (page: Page) => page.getByRole("dialog");
const openUser = async (page: Page, login: string) => {
  await page.getByRole("tab", { name: "Права", exact: true }).click();
  await page.getByRole("treeitem").filter({ hasText: "Пользователи" }).first().click();
  await page.getByPlaceholder("Поиск по логину").fill(login);
  await page.getByRole("button", { name: login, exact: true }).click();
};
const action = async (page: Page, name: string) => {
  await page.getByRole("button", { name: "Действия" }).click();
  await page.getByRole("menuitem", { name }).click();
};
const ofMine = async (page: Page, name: string) => {
  await page.locator("#ubtn").click();
  await page.getByRole("button", { name }).click();
};
const keyOf = async (page: Page) => {
  const key = dialog(page).locator("code");
  await expect(key).toHaveText(/^([A-Z2-7]{4} )+[A-Z2-7]{1,4}$/);
  return (await key.innerText()).replace(/\s/g, "");
};
// Состояние 2FA в карточке пользователя (прототип 174: блок «Двухфакторная аутентификация»)
const state = (page: Page) => page.locator("main").getByRole("group", { name: "2FA", exact: true });
const turnOn = (page: Page) => dialog(page).getByRole("button", { name: "Включить 2FA", exact: true });
/** Запросы на включение, которые ушли серверу. */
const enables = (page: Page) => {
  const sent: string[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith(ENABLE)) sent.push(r.postData() ?? "");
  });
  return sent;
};

test("F330: другому пользователю — ключ и QR, затем «Включить»; состояние меняется без перезагрузки", async ({
  page,
  openApp,
  stand,
}) => {
  const said: string[] = [];
  page.on("console", (m) => said.push(m.text()));
  await openApp();
  await openUser(page, "guard1");
  await expect(state(page)).toContainText("Не включена");
  await action(page, "Включить 2FA…");
  const key = await keyOf(page);
  await expect(dialog(page).getByRole("img", { name: "QR-код с ключом пользователя guard1" })).toBeVisible();
  // Код из приложения есть только у самого пользователя
  await expect(dialog(page).getByLabel("Код из приложения")).toHaveCount(0);
  await dialog(page).getByRole("button", { name: "Копировать" }).click();
  await expect(page.getByText("Консоль скопировала 1 ключ")).toBeVisible();
  expect(await pasted(page)).toBe(key);
  await turnOn(page).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByText("Сервер включил 2FA пользователю guard1")).toBeVisible();
  await expect(state(page)).toContainText("Включена");
  expect(await byCode(stand.url, "guard1")).toBe(true);
  // Ключ остался только у пользователя
  const stored = await page.evaluate<string>("JSON.stringify({ ...localStorage, ...sessionStorage })");
  const left = `${stored} ${page.url()} ${await page.locator("body").innerText()}`;
  expect([left, ...said].some((text) => text.includes(key) || text.includes(key.slice(0, 8)))).toBe(false);
});

test("F330: окно закрыли без включения — 2FA не изменилась, следующий ключ другой", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  const sent = enables(page);
  await openUser(page, "guard1");
  await action(page, "Включить 2FA…");
  const first = await keyOf(page);
  await dialog(page).getByRole("button", { name: "Отмена" }).click();
  await expect(dialog(page)).toHaveCount(0);
  await action(page, "Включить 2FA…");
  expect(await keyOf(page)).not.toBe(first);
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
  expect(sent).toEqual([]);
  expect(await byCode(stand.url, "guard1")).toBe(false);
});

test("F331: себе — только с верным кодом из приложения", async ({ page, openApp, stand }) => {
  await openApp();
  await ofMine(page, "Включить 2FA…");
  const key = await keyOf(page);
  const code = dialog(page).getByLabel("Код из приложения");
  await expect(turnOn(page)).toBeDisabled();
  await code.fill("12 34");
  await expect(code).toHaveValue("1234");
  await expect(turnOn(page)).toBeDisabled();
  await code.fill(await wrongFor(stand.url, key));
  await turnOn(page).click();
  await expect(code).toHaveAccessibleDescription(/Код не подошёл/);
  await expect(code).toBeFocused();
  // Окно и ключ остались
  expect(await keyOf(page)).toBe(key);
  expect(await byCode(stand.url, "root")).toBe(false);
  await code.fill(await codeOf(stand.url, key));
  await code.press("Enter");
  await expect(dialog(page)).toHaveCount(0);
  expect(await byCode(stand.url, "root")).toBe(true);
  // Меню уже предлагает выключить; у администратора — без кода
  await ofMine(page, "Выключить 2FA…");
  await expect(dialog(page).getByLabel("Код из приложения")).toHaveCount(0);
  await dialog(page).getByRole("button", { name: "Выключить 2FA" }).click();
  await expect(dialog(page)).toHaveCount(0);
  expect(await byCode(stand.url, "root")).toBe(false);
});

test("F332: выключение — вопрос с последствиями; «Отмена» ничего не меняет", async ({ page, openApp, stand }) => {
  await openApp();
  await openUser(page, "guard2");
  await expect(state(page)).toContainText("Включена");
  await action(page, "Выключить 2FA…");
  await expect(dialog(page)).toContainText("guard2 сможет войти только по паролю");
  await expect(dialog(page)).toContainText("Старый ключ больше не подойдёт");
  await dialog(page).getByRole("button", { name: "Отмена" }).click();
  expect(await byCode(stand.url, "guard2")).toBe(true);
  await action(page, "Выключить 2FA…");
  await dialog(page).getByRole("button", { name: "Выключить 2FA" }).click();
  await expect(state(page)).toContainText("Не включена");
  expect(await byCode(stand.url, "guard2")).toBe(false);
});

test("F331: без права на пользователей — только себя, в меню; выключить — с кодом; «Пользователи…» с причиной", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  // Код считаем по часам стенда, а не компьютера
  await json(`${stand.url}/test/clock`, { advanceSec: 600 });
  await letGuardsIn(stand.url, "NO");
  await json(`${stand.url}/test/act-as`, { login: "guard2" });
  await page.goto("about:blank");
  await page.goto(`${stand.url}/webui/dist/e2e/index.html#opt=sec`);
  const users = page.getByRole("button", { name: "Пользователи…" });
  await expect(users).toBeDisabled();
  await expect(users).toHaveAttribute("title", /может изменить администратор/);
  await ofMine(page, "Выключить 2FA…");
  const off = dialog(page).getByRole("button", { name: "Выключить 2FA" });
  const code = dialog(page).getByLabel("Код из приложения");
  await expect(off).toBeDisabled();
  await code.fill(await wrongFor(stand.url, GUARD2_KEY));
  await off.click();
  await expect(code).toHaveAccessibleDescription(/Код не подошёл/);
  expect(await byCode(stand.url, "guard2")).toBe(true);
  await code.fill(await codeOf(stand.url, GUARD2_KEY));
  await off.click();
  await expect(dialog(page)).toHaveCount(0);
  expect(await byCode(stand.url, "guard2")).toBe(false);
});

test("F330: управляющий пользователями администратора не меняет — причина в подсказке", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await letGuardsIn(stand.url, "ALL");
  await json(`${stand.url}/test/act-as`, { login: "guard1" });
  await page.reload();
  await openUser(page, "root");
  await page.getByRole("button", { name: "Действия" }).click();
  const item = page.getByRole("menuitem", { name: "Включить 2FA…" });
  await expect(item).toBeDisabled();
  await expect(item).toHaveAttribute("title", "2FA администратора может изменить только администратор");
});

test("ответ потерялся: ключ остаётся на экране, повтор говорит, что 2FA включена, закрыть без ключа — вопрос", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await openUser(page, "guard1");
  await action(page, "Включить 2FA…");
  const key = await keyOf(page);
  // Сервер команду выполнил, а ответ не дошёл
  await page.route(
    `**${ENABLE}`,
    async (route) => {
      await route.fetch();
      await route.abort();
    },
    { times: 1 },
  );
  await turnOn(page).click();
  await expect(dialog(page)).toContainText("Ответ сервера не пришёл");
  expect(await keyOf(page)).toBe(key);
  expect(await byCode(stand.url, "guard1")).toBe(true);
  await turnOn(page).click();
  await expect(dialog(page)).toContainText("Вероятно, сервер выполнил прошлый запрос");
  expect(await keyOf(page)).toBe(key);
  await dialog(page).getByRole("button", { name: "Закрыть", exact: true }).last().click();
  const ask = page.getByRole("dialog", { name: "Закрыть окно и потерять ключ?" });
  await ask.getByRole("button", { name: "Вернуться к ключу" }).click();
  await dialog(page).getByRole("button", { name: "Копировать" }).click();
  await expect(page.getByText("Консоль скопировала 1 ключ")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
});

test("уже включён кем-то другим: новый ключ не действует, и консоль его убирает", async ({ page, openApp, stand }) => {
  await openApp();
  await openUser(page, "guard1");
  await action(page, "Включить 2FA…");
  await keyOf(page);
  const { items } = (await json(`${stand.url}/access/users?limit=1000`)) as { items: { id: string; login: string }[] };
  const userId = items.find((u) => u.login === "guard1")?.id;
  // С 0.109.0 включают только ключ, который выдал сервер
  const { secret } = (await json(`${stand.url}/access/two-factor/secret`, { userId })) as { secret: string };
  await json(`${stand.url}${ENABLE}`, { assignments: [{ userId, secret }] });
  await turnOn(page).click();
  await expect(dialog(page)).toContainText("новый ключ не действует");
  await expect(dialog(page).locator("code")).toHaveCount(0);
});

const openList = async (page: Page, find: string) => {
  await page.getByRole("button", { name: "Пользователи…" }).click();
  await dialog(page).getByPlaceholder("Поиск по логину и имени").fill(find);
};
const mark = (page: Page, login: string) =>
  dialog(page)
    .getByRole("checkbox", { name: `Выбрать ${login}`, exact: true })
    .check();

test("F330, F331: нескольким — у каждого свой ключ; включить можно только после всех ключей; без копии — вопрос", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("#opt=sec");
  const sent = enables(page);
  await openList(page, "guard");
  await mark(page, "guard3");
  await mark(page, "guard4");
  let release = () => {};
  const held = new Promise<void>((ok) => (release = ok));
  await page.route("**/access/two-factor/secret", async (route) => {
    // guard4
    if (route.request().postData()?.includes("90000017")) await held;
    await route.continue();
  });
  await dialog(page).getByRole("button", { name: "Включить (2)…" }).click();
  const go = dialog(page).getByRole("button", { name: "Включить 2FA (2)" });
  await expect(dialog(page).locator("li code")).toHaveCount(1);
  await expect(go).toBeDisabled();
  release();
  await expect(dialog(page).locator("li code")).toHaveCount(2);
  const keys = (await dialog(page).locator("li code").allInnerTexts()).map((x) => x.replace(/\s/g, ""));
  expect(new Set(keys).size).toBe(2);
  expect(sent).toEqual([]);
  await go.click();
  await expect(dialog(page)).toContainText("2FA включена у 2 из 2");
  expect(sent).toHaveLength(1);
  expect(keys.every((key) => sent[0]?.includes(key))).toBe(true);
  expect([await byCode(stand.url, "guard3"), await byCode(stand.url, "guard4")]).toEqual([true, true]);
  await dialog(page).getByRole("button", { name: "Закрыть", exact: true }).last().click();
  const ask = page.getByRole("dialog", { name: "Закрыть окно и потерять ключи?" });
  await expect(ask).toContainText("ключи 2 пользователей");
  // Отказ безопаснее: он главный, на нём фокус, Enter возвращает к ключам
  const stay = ask.getByRole("button", { name: "Вернуться к ключам" });
  await expect(stay).toBeFocused();
  await expect(stay).toHaveClass(/\bpri\b/);
  await expect(ask.getByRole("button", { name: "Закрыть без ключей" })).not.toHaveClass(/\bpri\b/);
  await page.keyboard.press("Enter");
  await expect(ask).toHaveCount(0);
  await dialog(page).getByRole("button", { name: "Копировать ключи (2)" }).click();
  expect(await pasted(page)).toBe(`guard3\t${keys[0]}\nguard4\t${keys[1]}`);
  await dialog(page).getByRole("button", { name: "Закрыть", exact: true }).last().click();
  await expect(dialog(page)).toHaveCount(0);
});

test("F331: браузер без буфера обмена (страница по HTTP) — ключи копируются; QR-код первого открыт сразу", async ({
  page,
  openApp,
}) => {
  await page.addInitScript("navigator.clipboard.writeText = () => Promise.reject(new Error('no'))");
  await openApp("#opt=sec");
  await openList(page, "guard");
  await mark(page, "guard3");
  await mark(page, "guard4");
  await dialog(page).getByRole("button", { name: "Включить (2)…" }).click();
  await expect(dialog(page).getByRole("img", { name: "QR-код с ключом пользователя guard3" })).toBeVisible();
  await dialog(page).getByRole("button", { name: "Копировать ключи (2)" }).click();
  await expect(page.getByText("Не удалось скопировать")).toHaveCount(0);
  await expect(page.getByText("Консоль скопировала 2 ключа")).toBeVisible();
  const keys = (await dialog(page).locator("li code").allInnerTexts()).map((x) => x.replace(/\s/g, ""));
  expect(keys).toHaveLength(2);
  expect(await pasted(page)).toBe(`guard3\t${keys[0]}\nguard4\t${keys[1]}`);
});

test("F332: выключить у отмеченных — вопрос с числом; себя в списке не отметить; отбор по состоянию", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("#opt=sec");
  await openList(page, "root");
  await expect(dialog(page).getByRole("checkbox", { name: /^root\. Свою 2FA/ })).toBeDisabled();
  await openFilter(page, "Включена");
  await dialog(page).getByRole("button", { name: "Выбрать всех найденных (2)" }).click();
  await expect(dialog(page).getByRole("button", { name: /^Включить \(0\)/ })).toBeDisabled();
  await dialog(page).getByRole("button", { name: "Выключить (2)…" }).click();
  const ask = page.getByRole("dialog", { name: "Выключить 2FA у 2 пользователей?" });
  await ask.getByRole("button", { name: "Выключить (2)" }).click();
  await expect(page.getByText("Сервер выключил 2FA у 2 пользователей")).toBeVisible();
  expect([await byCode(stand.url, "guard2"), await byCode(stand.url, "director")]).toEqual([false, false]);
  // Список обновился сам
  await expect(dialog(page).getByRole("button", { name: "Включена 0" })).toBeVisible();
  await expect(dialog(page)).toContainText("Ничего не выбрано");
});
async function openFilter(page: Page, name: string) {
  await dialog(page).getByPlaceholder("Поиск по логину и имени").fill("");
  await dialog(page)
    .getByRole("button", { name: new RegExp(`^${name} \\d`) })
    .click();
}

/** Команды 2FA у отмеченных: «Ещё» на полосе, потом «2FA…». */
const openPicked = async (page: Page) => {
  await page.getByRole("toolbar").getByRole("button", { name: "Ещё", exact: true }).click();
  await page.getByRole("menuitem", { name: "2FA…", exact: true }).click();
};
/** «Права → Пользователи»: отметить в списке и открыть команды 2FA. */
const pickInList = async (page: Page, logins: readonly string[]) => {
  await page.getByRole("tab", { name: "Права", exact: true }).click();
  await page.getByRole("treeitem").filter({ hasText: "Пользователи" }).first().click();
  await page.getByPlaceholder("Поиск по логину").fill("guard");
  for (const login of logins) await page.getByRole("checkbox", { name: new RegExp(`${login}$`) }).check();
  await openPicked(page);
};

test("F331, F332: список пользователей — включить отмеченным сразу с ключами, выключить с вопросом", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  await pickInList(page, ["guard2", "guard3", "guard4"]);
  // guard2 уже с 2FA: включают двум, выключают одному
  await expect(page.getByRole("menuitem", { name: "Выключить 2FA (1)…" })).toBeVisible();
  await page.getByRole("menuitem", { name: "Включить 2FA (2)…" }).click();
  await expect(dialog(page).locator("li code")).toHaveCount(2);
  await expect(dialog(page).getByRole("button", { name: "Назад" })).toHaveCount(0);
  await dialog(page).getByRole("button", { name: "Копировать ключи (2)" }).click();
  await dialog(page).getByRole("button", { name: "Включить 2FA (2)" }).click();
  await expect(dialog(page)).toContainText("2FA включена у 2 из 2");
  expect([await byCode(stand.url, "guard3"), await byCode(stand.url, "guard4")]).toEqual([true, true]);
  // Ключи на экране, пока окно не закрыли: список под ним уже обновился
  await expect(dialog(page).locator("li code")).toHaveCount(2);
  await dialog(page).getByRole("button", { name: "Закрыть", exact: true }).last().click();
  await expect(dialog(page)).toHaveCount(0);
  await openPicked(page);
  await expect(page.getByRole("menuitem", { name: "Включить 2FA (0)…" })).toBeDisabled();
  await page.getByRole("menuitem", { name: "Выключить 2FA (3)…" }).click();
  await expect(dialog(page)).toContainText("Старые ключи больше не подойдут");
  await dialog(page).getByRole("button", { name: "Выключить (3)" }).click();
  await expect(dialog(page)).toHaveCount(0);
  for (const login of ["guard2", "guard3", "guard4"]) expect(await byCode(stand.url, login)).toBe(false);
});

test("F331: ключи не скопировали, а уходят кнопкой «Назад», — вопрос; «Вернуться» оставляет ключи", async ({
  page,
  openApp,
}) => {
  await openApp();
  await pickInList(page, ["guard3", "guard4"]);
  await page.getByRole("menuitem", { name: "Включить 2FA (2)…" }).click();
  await dialog(page).getByRole("button", { name: "Включить 2FA (2)" }).click();
  await expect(dialog(page)).toContainText("2FA включена у 2 из 2");
  await page.goBack();
  const ask = page.getByRole("dialog", { name: "Закрыть окно и потерять ключи?" });
  await ask.getByRole("button", { name: "Вернуться к ключам" }).click();
  await expect(ask).toHaveCount(0);
  await expect(dialog(page).locator("li code")).toHaveCount(2);
  await page.goBack();
  await ask.getByRole("button", { name: "Закрыть без ключей" }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByPlaceholder("Поиск по логину")).toHaveCount(0);
  // Вопроса больше нет: переходы свободны
  await page.goForward();
  await expect(page.getByPlaceholder("Поиск по логину")).toBeVisible();
  await expect(dialog(page)).toHaveCount(0);
});

test("F331: пользователь только в черновике — 2FA не предлагаем, в меню отмеченных названа причина", async ({
  page,
  openApp,
}) => {
  await openApp();
  await page.getByRole("tab", { name: "Права", exact: true }).click();
  await page.getByRole("treeitem").filter({ hasText: "Пользователи" }).first().click();
  await page.getByRole("button", { name: "Пользователь", exact: true }).click();
  const wizard = dialog(page);
  await wizard.getByLabel("Логин").fill("fresh.user");
  await wizard.getByRole("button", { name: "Сгенерировать" }).click();
  await wizard.getByRole("button", { name: "Далее" }).click();
  await wizard.getByRole("checkbox", { name: /^Оператор/ }).check();
  await wizard.getByRole("button", { name: "Далее" }).click();
  await wizard.getByRole("button", { name: "В черновик" }).click();
  await expect(wizard).toHaveCount(0);

  await page.getByRole("treeitem").filter({ hasText: "Пользователи" }).first().click();
  await page.getByPlaceholder("Поиск по логину").fill("fresh.user");
  await page.getByRole("checkbox", { name: /fresh\.user$/ }).check();
  await openPicked(page);
  await expect(page.getByText("Новых пользователей среди отмеченных: 1. Сначала применить изменения")).toBeVisible();
  await expect(page.getByRole("menuitem", { name: /^Включить 2FA/ })).toBeDisabled();
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "fresh.user", exact: true }).click();
  await page.getByRole("button", { name: "Действия" }).click();
  await expect(page.getByRole("menuitem", { name: "Сменить пароль…" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: /2FA/ })).toHaveCount(0);
});

test("система без 2FA: ни пункта, ни кнопки, ни состояния", async ({ page, openApp, stand }) => {
  const asked: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/access/two-factor/")) asked.push(r.url());
  });
  await openApp();
  const { capabilities } = (await json(`${stand.url}/reference`)) as { capabilities: { operations: string[] } };
  await json(`${stand.url}/test/reset`, {
    fixture: "demo",
    freezeClock: false,
    fixturePatch: {
      reference: {
        capabilities: { ...capabilities, operations: capabilities.operations.filter((x) => !/TwoFactor/.test(x)) },
      },
    },
  });
  await page.reload();
  await page.locator("#ubtn").click();
  await expect(page.getByLabel("Язык")).toBeVisible();
  await expect(page.getByRole("button", { name: /2FA/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await openUser(page, "guard1");
  await expect(page.locator("main").getByLabel("Логин")).toBeVisible();
  await expect(state(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Действия" }).click();
  await expect(page.getByRole("menuitem", { name: "Сменить пароль…" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: /2FA/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByRole("treeitem").filter({ hasText: "Пользователи" }).first().click();
  await page
    .getByRole("checkbox", { name: /guard1$/ })
    .first()
    .check();
  await page.getByRole("toolbar").getByRole("button", { name: "Ещё", exact: true }).click();
  await expect(page.getByRole("menuitem", { name: "Срок учётной записи…" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: /2FA/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByRole("tab", { name: "Опции", exact: true }).click();
  await page.getByText("Безопасность", { exact: true }).first().click();
  await expect(page.getByText("Двухфакторная аутентификация (2FA)")).toBeVisible();
  await expect(page.getByRole("button", { name: "Пользователи…" })).toHaveCount(0);
  expect(asked).toEqual([]);
});

/** Роль «Охрана» входит в консоль; ur — её право на пользователей, без него — только настройки домена. */
async function letGuardsIn(url: string, ur: "NO" | "ALL") {
  const { version, roles } = (await json(`${url}/access`)) as {
    version: string;
    roles: { name: string; id: string; spread?: unknown; global: { feat: string[]; ur: string } }[];
  };
  const found = roles.find((r) => r.name === "Охрана");
  if (!found) throw new Error("нет роли «Охрана»");
  const role = structuredClone(found);
  delete role.spread;
  const feat = [
    ...new Set([...role.global.feat, "WEB_UI_LOGIN", ur === "ALL" ? "USERS_RIGHTS_SETUP" : "SETTINGS_SETUP"]),
  ];
  await json(`${url}/access/apply`, {
    version,
    changes: [{ kind: "role", op: "set", id: role.id, value: { ...role, global: { ...role.global, ur, feat } } }],
    history: [],
    cellHistory: [],
  });
}
