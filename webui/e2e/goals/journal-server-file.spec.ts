import { readFile } from "node:fs/promises";
import { expect, test, type Unit } from "./goal.ts";

// Цель пользователя: «отдать службе безопасности всё, что случилось на одном сервере, текстовым файлом». Путь — журнал:
// период, один сервер, экспорт в TXT. Итог: в файле ровно те события, которые сервер отдаёт по этому отбору.

interface Event {
  id: string;
}
const WEEK = 7 * 24 * 3600_000;

test("события одного сервера — в текстовый файл", async ({ page, api, go }) => {
  await api.need("listJournal", "listJournalFacets");
  api.absent(!(await api.feature("journalByServer")), "система не отбирает журнал по серверу");
  const from = new Date(Date.now() - WEEK).toISOString();
  // Одно действие — одна строка: запись о запросе рядом с записью об объекте консоль не показывает
  const oneRow = (await api.feature("journalAuditObjects")) ? "&hideDetailedRequests=true" : "";
  const query = (server: Unit) => `/journal?limit=1000&levelNot=service&from=${from}&serverId=${server.uid}${oneRow}`;
  // Сервер, у которого события есть, но не все события журнала — его
  let server: Unit | undefined;
  for (const unit of await api.units("kind=server&limit=200"))
    if ((await api.all<Event>(query(unit))).length > 0) {
      server = unit;
      break;
    }
  api.absent(!server, "за неделю нет событий ни на одном сервере");
  if (!server) return;

  await go("#log");
  await page.getByRole("button", { name: "Период" }).click();
  await page.getByRole("button", { name: "За 7 дней" }).click();
  await page.locator(".jr-line").getByRole("button", { name: "Сервер" }).click();
  const places = page.getByRole("radiogroup", { name: "Сервер" });
  const find = places.getByRole("textbox");
  if (await find.isVisible()) await find.fill(server.name);
  await places.locator("label").filter({ hasText: server.name }).first().click();
  await page.keyboard.press("Escape");
  await expect(page.locator(".jr-line").getByRole("button", { name: /^Сервер: / })).toContainText(server.name);

  await page.getByRole("button", { name: "Экспорт…" }).click();
  const window = page.getByRole("dialog", { name: "Экспорт журнала" });
  await window.getByRole("radio", { name: /TXT/ }).check();
  const download = page.waitForEvent("download");
  await window.getByRole("button", { name: "Сохранить файл" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.txt$/);
  const lines = (await readFile(await file.path(), "utf8"))
    .replace(/^\ufeff/, "")
    .split("\r\n")
    .filter(Boolean);
  const saved = lines.slice(1).map((line) => line.split("\t")[0] ?? "");

  // Пока цель шла, могли появиться новые события и уйти за край недели старые: сверяем то, что было всё это время
  const now = await api.all<Event & { at: string }>(query(server));
  const known = new Set(now.map((e) => e.id));
  expect(saved.length).toBeGreaterThan(0);
  expect(saved.filter((id) => !known.has(id)).length).toBeLessThanOrEqual(1);
  const inFile = new Set(saved);
  expect(now.slice(5, -5).filter((e) => !inFile.has(e.id))).toEqual([]);
});
