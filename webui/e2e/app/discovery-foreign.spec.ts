import { expect, test } from "../stand.ts";

// docs/react-decisions.md, «Сверка 2026-12-12», С-1
const DOMAIN = "10000001-0000-4000-8000-000000000000";
const OFFICE = "20000001-0000-4000-8000-000000000000";

test("С-1. Чужой поиск в сети: окно показывает его сервер и категорию и не останавливает его", async ({
  page,
  stand,
  ui,
}) => {
  // Часы стоят: чужой поиск не кончится сам, пока окно его ждёт
  await fetch(`${stand.url}/test/reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fixture: "demo", freezeClock: true }),
  });
  // Другой администратор ищет с одного сервера
  const foreign = await fetch(`${stand.url}/units/${DOMAIN}/discovery`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ serverId: OFFICE }),
  });
  expect(foreign.status).toBe(202);
  const stops: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "DELETE" && r.url().includes("/discovery")) stops.push(r.url());
  });
  await page.goto(
    `${stand.url}/${ui === "old" ? "old/index.html" : "webui/dist/e2e/index.html"}#node=${DOMAIN}&tab=gen`,
  );
  await page.getByRole("button", { name: "Добавить устройства" }).click();
  await expect(
    page.getByText("Другой поиск в сети домена уже идёт. Окно показывает его сервер и категорию."),
  ).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Сервер", exact: true })).toHaveValue(OFFICE);
  await expect(page.getByRole("combobox", { name: "Категория", exact: true })).toHaveValue("ip");
  const now = (await (await fetch(`${stand.url}/units/${DOMAIN}/discovery`)).json()) as {
    state: string;
    serverId: string;
  };
  expect(now).toMatchObject({ state: "searching", serverId: OFFICE });
  expect(stops).toEqual([]);
});
