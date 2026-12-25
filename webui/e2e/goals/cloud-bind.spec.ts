import { expect, foreign, test, type Unit } from "./goal.ts";

// Цели пользователя: «смотреть камеры филиала с телефона через облако производителя, выход в интернет — через прокси»
// и «домен больше не должен быть доступен через облако; узнать, уйдут ли письма правил». Итог — состояние подключения
// домена на сервере (профиль vms.cloud/1). Токен выдаёт сайт облака, и он одноразовый: на чужом сервере цели нет.

interface Cloud {
  state: string;
  proxy?: { type: string; address?: string; user?: string; hasPassword?: boolean };
}
const cloudOf = (u: Unit) => (u.status as { observed?: { cloud?: Cloud } } | null | undefined)?.observed?.cloud;

test.beforeEach(async ({ api }) => {
  test.skip(foreign, "нужен настоящий токен облака");
  await api.need("runUnitAction");
  await api.needSection("settings");
  const kind = (await api.kinds()).find((k) => k.implements?.includes("vms.cloud/1"));
  api.absent(!kind?.actions?.some((a) => a.id === "cloud.bind"), "вид домена без команды cloud.bind");
});

test("облако: подключить домен филиала через прокси", async ({ page, api, go }) => {
  const domain = await api.pick("domain", (d) => cloudOf(d)?.state === "disconnected" && d.status?.link !== "offline");
  api.undo("отключить домен от облака", () =>
    api.send("POST", `/units/${encodeURIComponent(domain.uid)}/actions/cloud.unbind`, { params: {} }),
  );
  await go();
  await page.getByRole("tab", { name: "Опции", exact: true }).click();
  await page.locator("#tree").getByRole("button", { name: "AxxonNet" }).click();
  const row = page.getByRole("group", { name: domain.name, exact: true });
  await row.getByRole("button", { name: "Подключить…" }).click();
  const box = page.getByRole("dialog");
  await expect(box.getByRole("link", { name: /^Открыть / })).toHaveAttribute("href", /^https:/);
  await box.getByLabel("Токен", { exact: true }).fill("goal-token-1");
  await box.getByLabel("Прокси", { exact: true }).selectOption({ label: "HTTP" });
  await box.getByLabel("Адрес прокси").fill("10.20.0.8:3128");
  await box.getByLabel("Имя пользователя").fill("office");
  await box.getByLabel("Пароль", { exact: true }).fill("goal-proxy-1");
  await box.getByRole("button", { name: "Подключить", exact: true }).click();
  await expect(row).toContainText("Подключён");
  await expect(row).toContainText("Прокси: HTTP 10.20.0.8:3128, пользователь office");
  const cloud = cloudOf(await api.unit(domain.uid));
  expect(cloud).toMatchObject({
    state: "connected",
    proxy: { type: "http", address: "10.20.0.8:3128", user: "office", hasPassword: true },
  });
});

test("облако: отключить домен и узнать, что письма правил не уйдут", async ({ page, api, go }) => {
  const mail = await api.pick("email", (u) => u.properties["mode"] === "axxonnet" && !!u.domainId);
  const domain = await api.unit(mail.domainId ?? "");
  api.absent(cloudOf(domain)?.state !== "connected", "домен оповещателя не подключён к облаку");
  await go();
  await page.getByRole("tab", { name: "Опции", exact: true }).click();
  await page.locator("#tree").getByRole("button", { name: "AxxonNet" }).click();
  const row = page.getByRole("group", { name: domain.name, exact: true });
  await row.getByRole("button", { name: "Отключить…" }).click();
  await expect(page.getByRole("dialog")).toContainText(mail.name);
  await page.getByRole("dialog").getByRole("button", { name: "Отключить", exact: true }).click();
  await expect(row).toContainText("Не подключён");
  expect(cloudOf(await api.unit(domain.uid))?.state).toBe("disconnected");
  await go(`#node=${encodeURIComponent(mail.uid)}`);
  await expect(
    page.getByRole("status").filter({ hasText: "письма не уйдут. Подключить домен или выбрать режим" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Открыть страницу «" }).click();
  await expect(row).toBeVisible();
});
