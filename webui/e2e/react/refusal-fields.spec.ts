import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Щелчок по отказу сервера ставит фокус в поле, которое сервер назвал, а не рядом (прогон на бэкенде NGP, 2026-12-25):
// у «Включён» и «Тип» детектора, у срока и глубины хранилища камеры и у титров щелчок останавливался на блоке.
test.use({ ui: "new" });

interface Case {
  /** Поле, как его называет сервер (JSON Pointer) */
  field: string;
  control: (page: Page) => Locator;
  /** Правка, на которую сервер отвечает отказом */
  edit: (control: Locator) => Promise<unknown>;
}
const main = (page: Page) => page.getByRole("main");
const other = (select: Locator) =>
  select.evaluate((x) => {
    const el = x as unknown as { value: string; options: Iterable<{ value: string; disabled: boolean }> };
    return [...el.options].find((o) => !o.disabled && o.value !== el.value)?.value ?? "";
  });
/** Значения списка страница может получить позже самого поля: шрифты титров знает сервер источника. */
const pickOther = async (select: Locator) => {
  await expect.poll(() => other(select), "в списке есть другое значение").not.toBe("");
  await select.selectOption(await other(select));
};
const click = (x: Locator) => x.click();
const fill = (text: string) => (x: Locator) => x.fill(text);

const DETECTOR: Case[] = [
  {
    field: "enabled",
    control: (page) =>
      main(page)
        .getByRole("switch", { name: /^Включён/ })
        .first(),
    edit: click,
  },
  { field: "detectorKind", control: (page) => main(page).getByLabel(/^Тип/), edit: pickOther },
  { field: "sensitivity", control: (page) => main(page).getByLabel(/^Чувствительность/), edit: fill("13") },
  {
    field: "stream",
    control: (page) =>
      main(page)
        .getByLabel(/^Поток/)
        .first(),
    // Поле в свёрнутой «Тонкой настройке»: раздел закрывают снова, открыть его должен щелчок по отказу
    edit: async (x) => {
      const section = x.page().getByRole("heading", { name: /^Тонкая настройка/ });
      await section.click();
      await pickOther(x);
      await section.click();
      await expect(x).toBeHidden();
    },
  },
];
const storage = (label: string, row: number) => (page: Page) =>
  page.getByRole("region", { name: "Хранилища и запись" }).getByLabel(label).nth(row);
const RECORDING: Case[] = [
  { field: "retentionDays", control: storage("Срок, дней", 0), edit: fill("9") },
  { field: "minDepthDays", control: storage("Глубина не меньше, дней", 0), edit: fill("4") },
  { field: "preRecordSec", control: storage("Предзапись, с", 0), edit: fill("7") },
  { field: "extraArchives/0/retentionDays", control: storage("Срок, дней", 1), edit: fill("50") },
  { field: "extraArchives/1/minDepthDays", control: storage("Глубина не меньше, дней", 2), edit: fill("3") },
];
const TITLES: Case[] = [
  { field: "overlayFont", control: (page) => main(page).getByLabel("Шрифт", { exact: true }), edit: pickOther },
  { field: "overlayBgTransparency", control: (page) => main(page).getByRole("slider"), edit: fill("75") },
  {
    field: "receiptStartWords",
    control: (page) => main(page).getByLabel("Слова начала чека"),
    edit: async (x) => {
      await x.fill("НАЧАЛО");
      await x.press("Enter");
    },
  },
  {
    field: "words/1/msg",
    control: (page) => main(page).getByRole("textbox", { name: "Слово" }).nth(1),
    edit: fill("АКЦИЯ"),
  },
  {
    field: "words/1/color",
    control: (page) => main(page).getByRole("row").nth(2).getByLabel("Цвет текста"),
    edit: fill("#112233"),
  },
];

const ON_FRAME: Case[] = [
  {
    field: "overlays/0/area/x",
    control: (page) => main(page).getByLabel("Слева", { exact: false }).first(),
    edit: async (x) => {
      await x.fill("11");
      await x.press("Enter");
    },
  },
  {
    field: "overlayDurationSec",
    control: (page) => main(page).getByRole("spinbutton", { name: "Длительность, с" }),
    edit: async (x) => {
      await x.fill("25");
      await x.press("Enter");
    },
  },
];

/** Проверку плана сервер прошёл, а запись отклоняет — и называет поле. */
async function refuse(page: Page, uid: string, field: string) {
  await page.route("**/reference", async (route) => {
    const res = await route.fetch();
    const body = (await res.json()) as { capabilities: { operations: string[] } };
    const off = ["validateUnits", "createOperation"];
    body.capabilities.operations = body.capabilities.operations.filter((op) => !off.includes(op));
    await route.fulfill({ response: res, json: body });
  });
  const error = { field: `/properties/${field}`, code: "VALIDATION_FAILED", message: "" };
  await page.route(`**/units/${uid}`, (route) =>
    route.request().method() === "PATCH"
      ? route.fulfill({
          status: 422,
          contentType: "application/problem+json",
          body: JSON.stringify({ code: "VALIDATION_FAILED", message: "", errors: [error] }),
        })
      : route.fallback(),
  );
}

const places = [
  { name: "детектор", uid: "30000016-0000-4000-8000-000000000000", tab: "", cases: DETECTOR },
  { name: "камера, «Архив»", uid: "30000043-0000-4000-8000-000000000000", tab: "&tab=rec", cases: RECORDING },
  { name: "титры", uid: "30000082-0000-4000-8000-000000000000", tab: "&tab=overlay", cases: TITLES },
  { name: "титры на кадре", uid: "30000337-0000-4000-8000-000000000000", tab: "&tab=overlay", cases: ON_FRAME },
];
for (const { name, uid, tab, cases } of places)
  for (const { field, control, edit } of cases)
    test(`${name}: отказ в поле ${field} ведёт в само поле`, async ({ page, openApp }) => {
      await refuse(page, uid, field);
      await openApp(`#node=${uid}${tab}`);
      const target = control(page);
      await edit(target);
      await page.getByRole("button", { name: /^Показать план/ }).click();
      const plan = page.getByRole("dialog");
      await plan.getByRole("button", { name: /^Применить/ }).click();
      await plan.getByRole("alert").getByRole("listitem").getByRole("button").first().click();
      await expect(plan).toHaveCount(0);
      await expect(target).toBeFocused();
    });

test("детектор: отказ в «Включён» нейрофильтра ведёт к нему, а не к «Включён» детектора", async ({ page, openApp }) => {
  const uid = "30000027-0001-4000-8000-000000000000";
  await refuse(page, uid, "neuralFilter/enabled");
  await openApp(`#node=${uid}`);
  const filter = page.getByRole("switch", { name: "Отсеивать лишние объекты нейросетью" });
  await filter.click();
  await page.getByLabel("Файл нейрофильтра").selectOption({ index: 1 });
  await page.getByRole("button", { name: /^Показать план/ }).click();
  const plan = page.getByRole("dialog");
  await plan.getByRole("button", { name: /^Применить/ }).click();
  await plan.getByRole("alert").getByRole("listitem").getByRole("button").first().click();
  await expect(filter).toBeFocused();
});
