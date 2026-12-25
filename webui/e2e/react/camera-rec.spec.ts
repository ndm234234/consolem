import type { Page } from "@playwright/test";
import { clickApply, expect, test } from "../stand.ts";

test.use({ ui: "new" });
// «Главный вход»: локальное хранилище, карта памяти, правила записи
const CAMERA = "30000013-0000-4000-8000-000000000000";
// «Ворота №1»: ни детекторов, ни карты памяти
const PLAIN = "30000121-0000-4000-8000-000000000000";

const read = async (url: string) =>
  (await (await fetch(`${url}/units/${CAMERA}`)).json()) as { properties: Record<string, unknown> };

test("камера, «Архив»: второе хранилище, срок и поток — в план и на сервер", async ({ page, openApp, stand }) => {
  await openApp(`#node=${CAMERA}&tab=rec`);
  const storages = page.getByRole("region", { name: "Хранилища и запись" });
  await expect(storages.getByText("запись: ждёт · На сервере нет места")).toBeVisible();
  const add = storages.getByLabel("Привязать к хранилищу");
  await add.selectOption({ index: 1 });
  await expect(storages.getByLabel("Режим записи")).toHaveCount(2);
  await storages.getByLabel("Срок, дней").nth(1).fill("7");
  await page.getByRole("button", { name: /Показать план/ }).click();
  const plan = page.getByRole("dialog");
  await expect(plan.getByText("срок 7 дн.")).toBeVisible();
  await plan.getByRole("button", { name: /Применить/ }).click();
  await expect
    .poll(async () => {
      const { properties } = await read(stand.url);
      return properties["extraArchives"];
    })
    .toMatchObject([{ retentionDays: 7 }]);
});

test("камера, «Архив»: отвязать от хранилища", async ({ page, openApp, stand }) => {
  await openApp(`#node=${CAMERA}&tab=rec`);
  const storages = page.getByRole("region", { name: "Хранилища и запись" });
  await storages.getByRole("button", { name: /^Ещё · / }).click();
  await page.getByRole("menuitem", { name: "Отвязать от хранилища…" }).click();
  const question = page.getByRole("dialog");
  await expect(question.getByText("запись остановится")).toBeVisible();
  await question.getByRole("button", { name: "Отвязать" }).click();
  await expect(storages.getByText("Камера не привязана к хранилищу")).toBeVisible();
  await page.getByRole("button", { name: /Показать план/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /Применить/ })
    .click();
  await expect.poll(async () => (await read(stand.url)).properties).not.toHaveProperty("archiveId", expect.any(String));
});

test("камера, «Архив»: по движению — детектор и правило создаются отсюда", async ({ page, openApp }) => {
  await openApp(`#node=${PLAIN}&tab=rec`);
  const storages = page.getByRole("region", { name: "Хранилища и запись" });
  await storages.getByLabel("Режим записи").selectOption({ label: "По движению" });
  await expect(storages.getByText("Сервер создаст правило записи")).toBeVisible();
  await page.getByRole("button", { name: /Показать план/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /Применить/ })
    .click();
  await expect(storages.getByText("запускает запись, пока детектор видит движение")).toBeVisible();
  await expect(page.getByRole("region", { name: "Запись по правилам" })).toBeVisible();
});

test("камера, «Архив»: обход и скан", async ({ page, openApp }) => {
  await openApp(`#node=${CAMERA}&tab=rec`);
  const watches = page.getByRole("region", { name: "Обход архива устройства" });
  await watches.getByRole("button", { name: "Обход", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Сохранять").selectOption({ label: "Минуты вокруг находок" });
  await dialog.getByRole("button", { name: "Завести" }).click();
  await expect(watches.getByRole("cell", { name: /Минуты вокруг находок/ })).toBeVisible();
  await watches.getByRole("button", { name: "Снять" }).click();
  await dialog.getByRole("button", { name: "Снять" }).click();
  await expect(watches.getByRole("table")).toHaveCount(0);

  const scans = page.getByRole("region", { name: "Скан архива" });
  await scans.getByRole("button", { name: "Скан", exact: true }).click();
  await dialog.getByRole("button", { name: "Запустить" }).click();
  await expect(scans.getByRole("row", { name: "Движение" })).toBeVisible();
});

test("сервер сам обновил глубину хранилища, пока его правят, — чужой правкой это не считается", async ({
  page,
  openApp,
  stand,
}) => {
  // «Переговорная»: два дополнительных хранилища, глубину каждого пишет сервер
  const COPIES = "30000043-0000-4000-8000-000000000000";
  let more = 0;
  let theirs: number | null = null;
  await page.route(`**/units/${COPIES}`, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    const response = await route.fetch({ maxRetries: 2 });
    const unit = (await response.json()) as { properties: { extraArchives: Record<string, unknown>[] } };
    unit.properties.extraArchives = unit.properties.extraArchives.map((x, i) => ({
      ...x,
      depthDays: Number(x["depthDays"] ?? 0) + more,
      ...(i === 0 && theirs !== null && { minDepthDays: theirs }),
    }));
    return route.fulfill({ response, json: unit });
  });
  const touch = async (short: string) => {
    const path = `${stand.url}/units/${COPIES}`;
    const { version } = (await (await fetch(path)).json()) as { version: string };
    const read = page.waitForResponse((r) => r.url().endsWith(`/units/${COPIES}`) && r.request().method() === "GET");
    const res = await fetch(path, {
      method: "PATCH",
      headers: { "Content-Type": "application/merge-patch+json", "If-Match": `"${version}"` },
      body: JSON.stringify({ properties: { short } }),
    });
    expect(res.ok).toBe(true);
    await read;
  };
  await openApp(`#node=${COPIES}&tab=rec`);
  const storages = page.getByRole("region", { name: "Хранилища и запись" });
  await storages.getByLabel("Срок, дней").nth(1).fill("50");
  more = 1;
  await touch("7001");
  const open = page.getByRole("button", { name: /Показать план/ });
  const plan = page.getByRole("dialog");
  await open.click();
  await expect(plan.getByText("50 дн.")).toBeVisible();
  await expect(plan.getByRole("button", { name: "Оставить моё" })).toHaveCount(0);
  await plan.getByRole("button", { name: "Назад" }).click();
  // Настоящую чужую правку той же строки план по-прежнему показывает
  theirs = 2;
  await touch("7002");
  await open.click();
  const mine = plan.getByRole("button", { name: "Оставить моё" });
  await expect(mine).toBeVisible();
  // Правка доходит до сервера, хотя глубина там снова другая, и черновика больше нет
  await mine.click();
  more = 2;
  await clickApply(plan.getByRole("button", { name: /^Применить/ }));
  await expect(open).toHaveCount(0);
  const { properties } = (await (await fetch(`${stand.url}/units/${COPIES}`)).json()) as {
    properties: { extraArchives: { retentionDays?: number }[] };
  };
  expect(properties.extraArchives[0]?.retentionDays).toBe(50);
  // Число вернули к прежнему — правки нет
  const days = storages.getByLabel("Срок, дней").nth(1);
  await days.fill("51");
  await expect(open).toBeVisible();
  await days.fill("50");
  await expect(open).toHaveCount(0);
});

// Поля строки и режимы называет схема самой камеры. Бэкенд NGP не хранит «Глубину не меньше» (у камеры поле закрыто и
// пусто, в строках extraArchives его нет), а «По движению» включает только при создании камеры (И-128, И-129).
// Наш сервер умеет всё — меняем его ответ
type Fields = Record<string, { enum?: unknown[]; readOnly?: boolean; items?: { properties: Fields } }>;
async function narrow(page: Page, change: (own: Fields, extra: Fields) => void) {
  await page.route(`**/units/${CAMERA}/schema`, async (route) => {
    const response = await route.fetch({ maxRetries: 2 });
    const schema = (await response.json()) as { properties: Fields };
    change(schema.properties, schema.properties["extraArchives"]?.items?.properties ?? {});
    await route.fulfill({ response, json: schema });
  });
}
function without(fields: Fields, mode: string) {
  const field = fields["recordMode"];
  if (!field?.enum?.includes(mode)) throw new Error(`в схеме нет режима ${mode}`);
  field.enum = field.enum.filter((m) => m !== mode);
}

test("камера, «Архив»: чего нет в схеме камеры, того нет в строках хранилищ", async ({ page, openApp, stand }) => {
  await narrow(page, (own, extra) => {
    without(own, "motion");
    without(extra, "motion");
    own["minDepthDays"] = { ...own["minDepthDays"], readOnly: true };
    own["preRecordSec"] = { ...own["preRecordSec"], readOnly: true };
    for (const name of ["minDepthDays", "labels", "replicaOnDemand"]) Reflect.deleteProperty(extra, name);
  });
  await openApp(`#node=${CAMERA}&tab=rec`);
  const storages = page.getByRole("region", { name: "Хранилища и запись" });
  await storages
    .getByLabel("Привязать к хранилищу")
    .selectOption({ label: "Сетевое хранилище — Долгосрочный · сетевое" });
  const modes = storages.getByLabel("Режим записи");
  await expect(modes).toHaveCount(2);
  for (const mode of await modes.all()) {
    await expect(mode.getByRole("option", { name: "Всегда" })).toHaveCount(1);
    await expect(mode.getByRole("option", { name: "По движению" })).toHaveCount(0);
  }
  await expect(storages.getByLabel("Срок, дней")).toHaveCount(2);
  await expect(storages.getByRole("group", { name: /^Метки серверов/ })).toHaveCount(0);
  // Закрытое поле со значением видно, но не меняется; закрытое и пустое не показано
  await expect(storages.getByLabel("Глубина не меньше, дней")).toHaveCount(1);
  await expect(storages.getByLabel("Глубина не меньше, дней")).toHaveValue("14");
  await expect(storages.getByLabel("Глубина не меньше, дней")).toBeDisabled();
  await expect(storages.getByLabel("Предзапись, с")).toHaveCount(1);
  await expect(storages.getByLabel("Предзапись, с")).toBeEnabled();

  // Забор из хранилища: «Когда забирать» — поле, которого у этой камеры нет
  await modes.nth(1).selectOption({ label: "Репликация" });
  await storages.getByLabel("Откуда забирать").selectOption({ index: 1 });
  await expect(storages.getByLabel("Когда забирать")).toHaveCount(0);

  await storages.getByLabel("Срок, дней").nth(1).fill("7");
  await page.getByRole("button", { name: /Показать план/ }).click();
  await clickApply(page.getByRole("dialog").getByRole("button", { name: /Применить/ }));
  expect((await read(stand.url)).properties["extraArchives"]).toMatchObject([
    { retentionDays: 7, recordMode: "replica" },
  ]);
});

test("камера, «Архив»: режим, который уже стоит, остаётся в списке и без схемы — к нему можно вернуться", async ({
  page,
  openApp,
  stand,
}) => {
  const now = String((await read(stand.url)).properties["recordMode"]);
  await narrow(page, (own) => without(own, now));
  await openApp(`#node=${CAMERA}&tab=rec`);
  const mode = page.getByRole("region", { name: "Хранилища и запись" }).getByLabel("Режим записи").first();
  await expect(mode).toHaveValue(now);
  await mode.selectOption({ label: "Только по правилу" });
  await expect(page.getByRole("button", { name: /Показать план/ })).toBeVisible();
  await mode.selectOption(now);
  await expect(page.getByRole("button", { name: /Показать план/ })).toHaveCount(0);
});
