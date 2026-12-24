import { clickApply } from "../stand.ts";
import { expect, test, type Unit } from "./goal.ts";

// Цели пользователя: «у меня на компьютере файл со скриптом на Python — пусть сервер выполняет его всё время» (F285, F286,
// F291) и «началась тревога — сервер сам запускает мой файл» (F281). Итог на сервере: включённый скрипт с текстом файла
// на названном сервере; правило, шаг которого запускает файл с этого сервера.
test.use({ look: "asIs" });

const online = (u: Unit) => u.properties["allocated"] !== false && u.status?.link !== "offline";

test("скрипт из файла с компьютера: сервер выполняет его, пока он включён", async ({ page, api, go }) => {
  await api.need("createUnits", "deleteObjects");
  api.absent(!(await api.kinds()).some((k) => k.implements?.includes("vms.script/1")), "сервер не знает скриптов");
  const [server] = (await api.units("implements=vms.server/1&limit=200")).filter(online);
  api.absent(!server, "нет сервера на связи");
  if (!server) return;
  const scripts = () => api.units("implements=vms.script/1&limit=1000");
  const name = api.mark("Дверь на складе");
  await api.removeNew(
    "скрипт",
    scripts,
    (u) => u.uid,
    (u) => u.name === name,
    (fresh) => api.deleteObjects(fresh.map((u) => ({ id: u.uid, version: u.version }))),
  );

  await go();
  await page.getByRole("tab", { name: "Автоматизация" }).click();
  await page.getByRole("button", { name: /и другое$/ }).click();
  await page.getByRole("menuitem", { name: "Скрипт", exact: true }).click();
  const box = page.getByRole("dialog", { name: "Новый скрипт" });
  // Текст с пустой строкой и кириллицей: на сервер он приходит без потерь
  const code = "# Пишет время в файл раз в минуту\nimport time\n\nwhile True:\n    time.sleep(60)\n";
  await box
    .locator("input[type=file]")
    .setInputFiles({ name: "door.py", mimeType: "text/x-python", buffer: Buffer.from(code) });
  await expect(box.getByRole("textbox", { name: "Текст скрипта" })).toHaveValue(code);
  await box.getByLabel("Имя").fill(name);
  await box.getByRole("combobox", { name: "Сервер" }).selectOption(server.uid);
  await box.getByRole("switch", { name: "Включён" }).click();
  await box.getByRole("button", { name: "Создать", exact: true }).click();
  await expect(page.locator("#main").getByRole("heading", { level: 1 })).toContainText(name);

  const made = (await scripts()).find((u) => u.name === name);
  expect(made?.parentId).toBe(server.uid);
  const now = await api.unit(made?.uid ?? "");
  expect(now.properties).toMatchObject({ enabled: true, sourceType: "body", body: code });
  await go(`#script=${encodeURIComponent(now.uid)}`);
  await expect(page.locator("#main").getByRole("textbox", { name: "Текст скрипта" })).toHaveValue(code);
  await expect(page.locator("#main").getByRole("switch", { name: "Включён" })).toBeChecked();
});

test("правило по событию запускает файл из папки UserScripts сервера", async ({ page, api, go }) => {
  interface Rule {
    id: string;
    version: string;
    name: string;
    triggers: { event: string }[];
    steps: object[];
  }
  await api.need("createRule", "deleteObjects", "runUnitAction");
  const servers = (await api.units("implements=vms.server/1&limit=200")).filter(online);
  const actions = (await api.kinds()).find((k) => k.kind === "server")?.actions ?? [];
  api.absent(!actions.some((a) => a.id === "scripts.list"), "сервер не называет файлы UserScripts");
  let found: { server: Unit; file: string } | undefined;
  for (const server of servers) {
    // Имя сервера неповторимо: человек находит его поиском
    if (servers.filter((x) => x.name.includes(server.name)).length > 1) continue;
    const { result } = await api.send<{ result: { items: { name: string }[] } }>(
      "POST",
      `/units/${encodeURIComponent(server.uid)}/actions/scripts.list`,
      { idempotencyKey: crypto.randomUUID(), params: {} },
    );
    const file = result.items[0]?.name;
    if (file) found = { server, file };
    if (found) break;
  }
  api.absent(!found, "ни на одном сервере нет файлов UserScripts");
  if (!found) return;
  const { server, file } = found;
  const rules = async () => (await api.get<{ items: Rule[] }>("/rules")).items;
  const name = api.mark("Файл по тревоге");
  await api.removeNew(
    "правило",
    rules,
    (r) => r.id,
    (r) => r.name === name,
    (fresh) => api.deleteObjects(fresh.map((r) => ({ id: r.id, version: r.version }))),
  );

  await go();
  await page.getByRole("tab", { name: "Автоматизация" }).click();
  await page.getByRole("button", { name: "Правило", exact: true }).first().click();
  const wizard = page.getByRole("dialog", { name: "Новое правило" });
  await wizard.getByRole("radio", { name: /^По событию/ }).click();
  await wizard.getByRole("button", { name: "Далее" }).click();
  await wizard.getByRole("radio", { name: /^С нуля/ }).click();
  await wizard.getByRole("button", { name: "Создать правило" }).click();
  await page.getByLabel("Название").fill(name);
  // На чужом сервере файл настоящий: правило не должно его запустить
  await page.getByRole("radio", { name: "Выключено" }).click();
  const main = page.locator("#main");
  await main
    .getByRole("combobox", { name: "Добавить событие", exact: true })
    .selectOption({ label: "Детектор: движение" });
  const event = page.getByRole("dialog", { name: "Новое событие 1" });
  await event.getByRole("button", { name: "Добавить событие" }).click();
  await main
    .getByRole("combobox", { name: "Добавить действие", exact: true })
    .selectOption({ label: "Запустить скрипт" });
  const step = page.getByRole("dialog", { name: "Новый шаг 1" });
  await step.getByRole("button", { name: /^Выбрать сервер/ }).click();
  const pick = page.getByRole("dialog", { name: /^Выбрать/ });
  await pick.getByRole("textbox").fill(server.name);
  await pick.getByRole("checkbox").filter({ hasText: server.name }).first().click();
  await pick.getByRole("button", { name: "Готово" }).click();
  await step.getByLabel(/^Скрипт/).selectOption(file);
  await step.getByRole("button", { name: "Добавить шаг" }).click();
  await page.getByRole("button", { name: /^Показать план/ }).click();
  await clickApply(page.getByRole("dialog").getByRole("button", { name: /^Применить/ }));

  await expect
    .poll(async () => (await rules()).find((r) => r.name === name)?.steps, { message: "шаг правила на сервере" })
    .toMatchObject([{ action: "script", params: { script: file }, target: { include: [{ uid: server.uid }] } }]);
});
