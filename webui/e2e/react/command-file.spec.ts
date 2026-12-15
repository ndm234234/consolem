import { expect, test } from "../stand.ts";

// Параметр команды format: file (контракт 0.85.0): файл уходит через POST /files, в команду — его id.
// Своей команды объекта с файлом у наборов нет («Установить пакет…» — команда вида): поле добавляем команде агента.
test.use({ ui: "new" });

test("файл в форме команды: выбрать, отказ по типу, заменить, отправить id", async ({ page, openApp }) => {
  await page.route(/\/kinds(\?|$)/, async (route) => {
    const res = await route.fetch();
    const body = (await res.json()) as { items: { kind: string; actions?: Record<string, unknown>[] }[] };
    const check = body.items.find((k) => k.kind === "agent.agent")?.actions?.find((a) => a["id"] === "check");
    const file = { type: "string", format: "file", "x-label": { text: "Архив", lang: "ru" } };
    Object.assign(check ?? {}, { params: { type: "object", required: ["fileId"], properties: { fileId: file } } });
    await route.fulfill({ response: res, json: body });
  });
  const sent: unknown[] = [];
  await page.route("**/actions/check", async (route) => {
    sent.push(route.request().postDataJSON());
    await route.fulfill({ json: { result: {} } });
  });
  let release = () => {};
  const held = new Promise<void>((ok) => (release = ok));
  await page.route(/\/files\?/, async (route) => {
    await held;
    await route.continue();
  });

  await openApp("#node=agent-Support_1", "agents");
  await page.getByRole("button", { name: "Проверить" }).click();
  const dialog = page.getByRole("dialog");
  const field = dialog.locator("input[type=file]");
  const run = dialog.getByRole("button", { name: "Выполнить" });
  await expect(dialog.getByText("Файл не выбран")).toBeVisible();

  await field.setInputFiles({ name: "фильм.mp4", mimeType: "video/mp4", buffer: Buffer.from("x") });
  await expect(dialog.getByRole("alert")).toHaveText("фильм.mp4: файлы этого типа система не принимает");

  // Windows называет zip по-своему
  const zip = { name: "agt-tools-0.4.0.zip", mimeType: "application/x-zip-compressed", buffer: Buffer.from("zip") };
  await field.setInputFiles(zip);
  await expect(dialog.getByText("agt-tools-0.4.0.zip · загружается…")).toBeVisible();
  await expect(run).toBeDisabled();
  if (process.env["SHOT"]) await page.screenshot({ path: process.env["SHOT"] + "1.png" });
  release();
  await expect(dialog.getByText("agt-tools-0.4.0.zip", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  if (process.env["SHOT"]) await page.screenshot({ path: process.env["SHOT"] + "2.png" });
  await run.click();
  await expect(dialog).toHaveCount(0);
  expect(sent).toHaveLength(1);
  expect((sent[0] as { params: { fileId: string } }).params.fileId).toMatch(/^f/);
});
