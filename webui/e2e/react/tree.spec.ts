import type { Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

interface Unit {
  uid: string;
  name: string;
  version: string;
  domainId: string;
}
test.use({ ui: "new" });

test("дерево: срезы, раскрытие, клавиши, выбор", async ({ page, openApp }) => {
  await openApp();
  const tree = page.getByRole("tree");
  const row = (name: string) => tree.getByRole("treeitem", { name }).first();
  await expect(row("Домен 1")).toHaveAttribute("aria-selected", "true");
  await row("Входные группы").locator(".tw").click();
  await expect(tree.getByRole("treeitem", { level: 3 }).first()).toBeVisible();

  await tree.focus();
  await page.keyboard.press("ArrowDown");
  await expect(row("Входные группы")).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowLeft");
  await expect(row("Входные группы")).toHaveAttribute("aria-expanded", "false");
  await page.keyboard.press("ArrowLeft");
  await expect(row("Домен 1")).toHaveAttribute("aria-selected", "true");

  await page.locator("#viewBtn").click();
  await expect(row("Нераспределённые серверы")).toBeVisible();
  await page.goBack();
  await expect(tree).toBeVisible();
});

test("дерево: ссылка на камеру раскрывает путь; чужая правка видна без перезагрузки", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  const found = await fetch(`${stand.url}/units?kind=camera&q=${encodeURIComponent("Главный вход")}`);
  const { items } = (await found.json()) as { items: Unit[] };
  const camera = items.find((u) => u.name === "Главный вход");
  if (!camera) throw new Error("В наборе нет камеры «Главный вход»");
  await openApp(`?again#node=${camera.uid}`);
  const row = page.getByRole("treeitem", { selected: true });
  await expect(row).toContainText("1. Главный вход");
  await expect(row).toBeInViewport();

  const unit = (await (await fetch(`${stand.url}/units/${camera.uid}`)).json()) as Unit;
  const res = await fetch(`${stand.url}/units/${camera.uid}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", "If-Match": `"${unit.version}"` },
    body: JSON.stringify({ name: "Чужое имя" }),
  });
  expect(res.status).toBe(200);
  await expect(row).toContainText("1. Чужое имя");
});

test("дерево: путь к объекту ещё читается, а человек открыл другой — дерево его не возвращает", async ({
  page,
  openApp,
}) => {
  // Хранилище в «Папках» не стоит: дерево по ссылке к нему меняет раскладку, когда придёт путь
  let release = () => {};
  const gate = new Promise<void>((ok) => (release = ok));
  const storage = "50000001-0000-4000-8000-000000000000";
  let asked = 0;
  await page.route(/\/tree\/paths\?/, async (route) => {
    if (route.request().url().includes(storage)) asked++;
    await gate;
    await route.continue();
  });
  await openApp(`#node=${storage}&tab=cams`);
  const main = page.getByRole("main");
  await expect.poll(() => asked).toBe(1);
  await main.getByRole("link", { name: "Главный вход" }).click();
  await expect(main.getByRole("region", { name: "Хранилища и запись" })).toBeVisible();
  const answer = page.waitForResponse((r) => r.url().includes("/tree/paths?") && r.url().includes(storage));
  release();
  await answer;
  await expect(page.getByRole("treeitem", { selected: true })).toContainText("1. Главный вход");
  // Дерево, которое не бросило поиск, спросило бы путь и в другой раскладке, а потом вернуло бы хранилище
  await page.waitForTimeout(500);
  expect(asked).toBe(1);
  await expect(main.getByRole("region", { name: "Хранилища и запись" })).toBeVisible();
});

test("дерево: ссылка на объект не из папок выключает «Папки» и раскрывает путь по серверам", async ({
  page,
  openApp,
}) => {
  await openApp("#node=50000001-0000-4000-8000-000000000000");
  const row = page.getByRole("treeitem", { selected: true });
  await expect(row).toContainText("Хранилище — Офис");
  await expect(row).toBeInViewport();
  await expect(page.locator("#viewBtn")).toHaveAttribute("aria-pressed", "false");

  await openApp("?again#node=20000001-0000-4000-8000-000000000000");
  await expect(row).toContainText("Центр/Сервер — Офис");
  // Общее хранилище домена — в том же срезе, под доменом
  await openApp("?more#node=50000013-0000-4000-8000-000000000000");
  await expect(page.locator("main")).toContainText("Сетевое хранилище — Тревоги");
  await expect(page.getByRole("button", { name: /^Хранилища/ })).toHaveAttribute("aria-pressed", "false");
  await expect(row).toContainText("Сетевое хранилище — Тревоги");
});

/** Срез «Детекторы»: «Стойка 2» лежит не в открытой папке. В дереве видов её детектор всё равно есть, только бледный. */
const RACK = "30000183-0000-4000-8000-000000000000";
async function openDetectors(page: Page, openApp: (hash: string) => Promise<void>) {
  await openApp("#node=40000001-0000-4000-8000-000000000000&slice=det&group=folder");
  const kind = page.getByRole("treeitem", { name: "Нейросетевой трекер", level: 1 });
  await kind.locator(".tw").click();
  await expect(kind).toHaveAttribute("aria-expanded", "true");
  const made = page.getByRole("treeitem", { name: "Стойка 2" });
  await expect(made).toHaveCount(0);
  return { kind, made };
}
/** Объект создал кто-то другой */
async function create(stand: { url: string }, item: object): Promise<Unit> {
  const res = await fetch(`${stand.url}/units`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
    body: JSON.stringify({ items: [item] }),
  });
  const { done } = (await res.clone().json()) as { done?: { units: Unit[] }[] };
  const unit = done?.[0]?.units[0];
  if (!unit) throw new Error(await res.text());
  return unit;
}
const addDetector = (stand: { url: string }, parentId: string) =>
  create(stand, {
    kind: "det",
    parentId,
    name: "Чужой",
    properties: { detectorKind: "other", analyticsKind: "neural" },
  });

test("дерево: ушли в другой раздел, пока «Детекторы» перечитывались, — вернулись, и новый детектор в дереве есть", async ({
  page,
  openApp,
  stand,
}) => {
  const { kind, made } = await openDetectors(page, openApp);
  let release = () => {};
  const gate = new Promise<void>((ok) => (release = ok));
  let asked = 0;
  await page.route(/\/units\?.*kind=det/, async (route) => {
    asked++;
    await gate;
    await route.continue();
  });
  await addDetector(stand, RACK);
  await expect.poll(() => asked).toBeGreaterThan(0);
  const rail = page.locator(".rail");
  await rail.getByRole("tab", { name: "Автоматизация" }).click();
  await expect(kind).toHaveCount(0);
  release();
  await rail.getByRole("tab", { name: "Оборудование" }).click();
  await expect(made).toHaveCount(1);
  await expect(made).toHaveClass(/n-slice-empty/);
});

test("дерево: детектор создали, пока «Детекторы» перечитывались из-за другого, — он в дереве и в числе", async ({
  page,
  openApp,
  stand,
}) => {
  const { made } = await openDetectors(page, openApp);
  const count = page.getByRole("button", { name: /^Детекторы/ }).first();
  const before = Number((await count.innerText()).replace(/\D/g, ""));
  const { items } = (await (await fetch(`${stand.url}/units?kind=det&limit=1`)).json()) as {
    items: { parentId: string }[];
  };

  // Сервер ответил сразу, ответ в пути: второго детектора в нём нет
  let release = () => {};
  const gate = new Promise<void>((ok) => (release = ok));
  let waiting = 0;
  let answered = 0;
  await page.route(/\/units\?.*kind=det/, async (route) => {
    waiting++;
    const response = await route.fetch();
    waiting--;
    answered++;
    await gate;
    await route.fulfill({ response });
  });
  // Событие дошло до консоли: по нему она читает заново и «ОПС/СКД»
  const heard = () => page.waitForRequest(/\/units\?.*kind=[^&]*acfa/);
  for (const camera of [items[0]?.parentId ?? "", RACK]) {
    const event = heard();
    await addDetector(stand, camera);
    await event;
    await expect.poll(() => answered > 0 && !waiting).toBe(true);
  }
  release();
  await expect(count).toContainText(String(before + 2));
  await expect(made).toHaveCount(1);
});

test("дерево: сервер, хранилище и детектор создал кто-то другой — числа срезов верны без перезагрузки", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("#node=10000001-0000-4000-8000-000000000000&slice=arch");
  const slices = {
    Серверы: "implements=vms.server/1",
    Хранилища: "implements=vms.archive/1",
    Детекторы: "kind=det,recognizer.ext,tracker.global",
  };
  const agree = async () => {
    for (const [name, of] of Object.entries(slices)) {
      const { items } = (await (await fetch(`${stand.url}/units?${of}&limit=1000`)).json()) as { items: Unit[] };
      const button = page.locator(".ph").getByRole("button", { name: new RegExp(`^${name} `) });
      await expect(button).toHaveAccessibleName(`${name} ${items.length}`);
    }
  };
  await agree();

  // У «Парковки» хранилищ не было: срез её не показывал
  const parking = page.getByRole("treeitem", { name: "Сервер — Парковка" });
  await expect(parking).toHaveCount(0);
  await create(stand, {
    kind: "archive.local",
    parentId: "20000007-0000-4000-8000-000000000000",
    name: "Чужое",
    properties: { storage: "block", encrypted: false, retentionDays: 30, provider: null },
    children: [
      {
        kind: "volume",
        name: "C:",
        properties: { disk: "C:", sizeBytes: 5e9, mode: "file", dir: "C:\\Чужое", file: "1.afs" },
      },
    ],
  });
  await agree();
  await expect(parking).toHaveCount(1);

  await create(stand, {
    kind: "server",
    name: "Чужой",
    domainId: "10000001-0000-4000-8000-000000000000",
    properties: { ip: "10.9.9.9", port: 20111 },
  });
  await agree();
  const { uid, version } = await addDetector(stand, RACK);
  await agree();
  const gone = await fetch(`${stand.url}/units/${uid}`, { method: "DELETE", headers: { "If-Match": `"${version}"` } });
  expect(gone.ok, await gone.text()).toBe(true);
  await agree();
});

test("избранное: закрыто при загрузке, раскрывается после добавления", async ({ page, openApp }) => {
  await openApp();
  const head = page.getByRole("button", { name: /^Избранное/ });
  // Числа срезов переносят кнопки на другую строку и сдвигают дерево
  await expect(page.locator(".ph").getByRole("button", { name: /^Детекторы \d/ })).toBeVisible();
  await page.getByRole("treeitem", { name: "Домен 1" }).first().hover();
  await page.getByRole("button", { name: "В избранное", exact: true }).first().click();
  await expect(page.getByText("«Домен 1» — в избранном")).toBeVisible();
  await expect(head).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator(".fav-row .fav-sub")).toHaveCount(1);
  await page.reload();
  await expect(head).toHaveAttribute("aria-expanded", "false");
  await head.click();
  await page.getByRole("button", { name: "Убрать «Домен 1» из избранного" }).click();
  await expect(head).toBeHidden();
});

test("дерево: камеры «Только по правилу» нет в группе «Без записи»; камера без хранилища там есть", async ({
  page,
  openApp,
  stand,
}) => {
  const found = await fetch(`${stand.url}/units?kind=camera&q=${encodeURIComponent("Главный вход")}`);
  const [cam] = ((await found.json()) as { items: Unit[] }).items;
  if (!cam) throw new Error("на стенде нет камеры «Главный вход»");
  const patched = await fetch(`${stand.url}/units/${cam.uid}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", "If-Match": `"${cam.version}"` },
    body: JSON.stringify({ properties: { recordMode: "none" } }),
  });
  expect(patched.ok).toBe(true);
  const bare = (await (
    await fetch(`${stand.url}/units?implements=vms.camera/1&noArchive=true&domainId=${cam.domainId}`)
  ).json()) as {
    items: Unit[];
  };
  const [without] = bare.items;
  if (!without) throw new Error("на стенде нет камеры без хранилища");

  await openApp();
  const tree = page.getByRole("tree");
  // Дерево рисует только видимые строки: состав группы — по ответу, из которого она построена
  const read = page.waitForResponse((r) => r.url().includes("noArchive=true"));
  await page.locator("#viewBtn").click();
  await tree.getByRole("treeitem", { name: "Без записи" }).first().locator(".tw").click();
  const ids = ((await (await read).json()) as { items: Unit[] }).items.map((u) => u.uid);
  expect(ids).toContain(without.uid);
  expect(ids).not.toContain(cam.uid);
  await expect(tree.getByRole("treeitem", { name: without.name }).first()).toBeVisible();
});
