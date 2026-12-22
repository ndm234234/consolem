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
/** Объект удалил кто-то другой */
async function remove(stand: { url: string }, uid: string) {
  const at = `${stand.url}/units/${uid}`;
  const { version } = (await (await fetch(at)).json()) as Unit;
  const res = await fetch(at, { method: "DELETE", headers: { "If-Match": `"${version}"` } });
  expect(res.ok, await res.text()).toBe(true);
}
/** Объект изменил кто-то другой */
async function edit(stand: { url: string }, uid: string, body: object) {
  const at = `${stand.url}/units/${uid}`;
  const { version } = (await (await fetch(at)).json()) as Unit;
  const headers = { "Content-Type": "application/json", "If-Match": `"${version}"` };
  const res = await fetch(at, { method: "PATCH", headers, body: JSON.stringify(body) });
  expect(res.ok, await res.text()).toBe(true);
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
  const { uid } = await addDetector(stand, RACK);
  await agree();
  await remove(stand, uid);
  await agree();
});

test("дерево: папку удалил кто-то другой — строки нет без перезагрузки, её устройства — в «Без папки»", async ({
  page,
  openApp,
  stand,
}) => {
  // Дерево рисует только строки в окне: группа должна поместиться целиком
  await page.setViewportSize({ width: 1440, height: 1800 });
  await openApp("#node=10000001-0000-4000-8000-000000000000&slice=cam&group=folder");
  const row = (name: string) => page.getByRole("treeitem", { name });
  // Пока срез не прочитан, «Без папки» есть у каждого домена
  await expect(row("Без папки")).toHaveCount(1);
  for (const name of ["Без папки", "Офис на Тверской", "Главное здание"]) await row(name).locator(".tw").click();
  await expect(row("Входная группа")).toHaveCount(1);
  await expect(row("Без папки")).toHaveAttribute("aria-expanded", "true");
  await expect(row("Контроллер охраны — вход")).toHaveCount(0);

  await remove(stand, "40000003-0000-4000-8000-000000000000");
  await expect(row("Входная группа")).toHaveCount(0);
  await expect(row("Контроллер охраны — вход")).toHaveCount(1);
});

test("дерево: папку удалил кто-то другой, пока ветка закрыта, — ветку открыли, папки в ней нет", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("#node=10000001-0000-4000-8000-000000000000&slice=cam&group=folder");
  const row = (name: string) => page.getByRole("treeitem", { name });
  for (const name of ["Входные группы", "Офис на Тверской", "Главное здание"])
    await row(name).first().locator(".tw").click();
  await expect(row("Входная группа")).toHaveCount(1);
  await row("Главное здание").locator(".tw").click();
  await expect(row("Входная группа")).toHaveCount(0);

  await remove(stand, "40000003-0000-4000-8000-000000000000");
  // Строку в открытой ветке правят: её обновление не снимает с закрытой пометку «прочитать заново»
  await edit(stand, "30000197-0000-4000-8000-000000000000", { name: "Чужая правка" });
  await expect(row("Чужая правка")).toHaveCount(1);
  await row("Главное здание").locator(".tw").click();
  await expect(row("Инженерные системы")).toHaveCount(1);
  await expect(row("Входная группа")).toHaveCount(0);
});

test("дерево: хранилище удалил кто-то другой — строки нет без перезагрузки, его камеры — в «Камерах без архива»", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp("#node=10000001-0000-4000-8000-000000000000&slice=arch");
  const row = (name: string) => page.getByRole("treeitem", { name });
  for (const name of ["Сервер — Цех", "Камеры без архива"]) await row(name).locator(".tw").click();
  await expect(row("Хранилище — Цех")).toHaveCount(1);
  await expect(row("Камеры без архива")).toHaveAttribute("aria-expanded", "true");
  await expect(row("Ангар — ворота")).toHaveCount(1);
  await expect(row("Упаковка")).toHaveCount(0);

  await remove(stand, "50000004-0000-4000-8000-000000000000");
  await expect(row("Хранилище — Цех")).toHaveCount(0);
  await expect(row("Упаковка")).toHaveCount(1);
});

// Групп «Без папки», «Без записи» и «Службы» сервер не знает: событие называет сервер или домен. Приходит оно не чаще раза
// в секунду, а открытую группу консоль читает не чаще раза в 3 с: правки подряд видны не сразу
const SOON = { timeout: 10_000 };
const DOMAIN = "10000001-0000-4000-8000-000000000000";
const HALL = "30000257-0000-4000-8000-000000000000";
const camera = (name: string, serverId: string) => ({
  kind: "camera",
  name,
  domainId: DOMAIN,
  properties: { serverId, ip: "10.9.9.9", port: 80, vendor: "Hikvision", model: "DS-2CD2143G2" },
});

test("дерево: камеры правит кто-то другой — открытая группа «Без папки» верна без перезагрузки", async ({
  page,
  openApp,
  stand,
}) => {
  await page.setViewportSize({ width: 1440, height: 1800 });
  await openApp(`#node=${DOMAIN}&slice=cam&group=folder`);
  const row = (name: string) => page.getByRole("treeitem", { name });
  await expect(row("Без папки")).toHaveCount(1);
  await row("Без папки").locator(".tw").click();
  for (const name of ["Кухня", "Раздача"]) await expect(row(name)).toHaveCount(1);
  await expect(row("Стойка 2")).toHaveCount(0);

  await edit(stand, HALL, { name: "Зал приёмов" });
  await remove(stand, "30000258-0000-4000-8000-000000000000");
  await edit(stand, "30000255-0000-4000-8000-000000000000", { folders: ["40000030-0000-4000-8000-000000000000"] });
  await edit(stand, RACK, { folders: [] });
  await create(stand, camera("Чужая камера", "20000001-0000-4000-8000-000000000000"));
  for (const name of ["Зал приёмов", "Стойка 2", "Чужая камера"]) await expect(row(name)).toHaveCount(1, SOON);
  for (const name of ["Кухня", "Раздача"]) await expect(row(name)).toHaveCount(0, SOON);
});

test("дерево: группу «Без папки» закрыли, камеру правит кто-то другой — группу читают, когда её открыли", async ({
  page,
  openApp,
  stand,
}) => {
  await page.setViewportSize({ width: 1440, height: 1800 });
  await openApp(`#node=${DOMAIN}&slice=cam&group=folder`);
  const row = (name: string) => page.getByRole("treeitem", { name });
  await expect(row("Без папки")).toHaveCount(1);
  await row("Без папки").locator(".tw").click();
  await expect(row("Кухня")).toHaveCount(1);
  await row("Без папки").locator(".tw").click();
  await expect(row("Кухня")).toHaveCount(0);

  let read = 0;
  page.on("request", (r) => (read += Number(r.url().includes("noFolder=true"))));
  // Событие дошло до консоли: по нему она читает заново и «ОПС/СКД»
  const heard = page.waitForRequest(/\/units\?.*kind=[^&]*acfa/);
  await edit(stand, "30000258-0000-4000-8000-000000000000", { name: "Кухня гостей" });
  await heard;
  expect(read).toBe(0);
  await row("Без папки").locator(".tw").click();
  await expect(row("Кухня гостей")).toHaveCount(1);
});

test("дерево: службы правит кто-то другой — открытая группа «Службы» верна без перезагрузки", async ({
  page,
  openApp,
  stand,
}) => {
  await page.setViewportSize({ width: 1440, height: 1800 });
  await openApp(`#node=${DOMAIN}&slice=all&group=folder`);
  const row = (name: string) => page.getByRole("treeitem", { name });
  await row("Службы").first().locator(".tw").click();
  for (const name of ["Email — дежурная смена", "SMS — охрана"]) await expect(row(name)).toHaveCount(1);

  await edit(stand, "30000005-0000-4000-8000-000000000000", { name: "Чужая почта" });
  await remove(stand, "30000006-0000-4000-8000-000000000000");
  const serverId = "20000001-0000-4000-8000-000000000000";
  await create(stand, { kind: "sms", name: "Чужая служба", domainId: DOMAIN, properties: { serverId } });
  await create(stand, { kind: "spk", name: "Чужой динамик", parentId: serverId, properties: {} });
  for (const name of ["Чужая почта", "Чужая служба", "Чужой динамик"]) await expect(row(name)).toHaveCount(1, SOON);
  await expect(row("SMS — охрана")).toHaveCount(0, SOON);

  // Камеру правят — о службах спрашивают только её сервер, а не каждый сервер домена
  const asked: string[] = [];
  page.on("request", (r) => {
    const query = new URL(r.url()).searchParams;
    if (query.get("kind")?.includes("spk") && query.has("parentId")) asked.push(query.get("parentId") ?? "");
  });
  await edit(stand, HALL, { name: "Зал приёмов" });
  await expect.poll(() => asked, SOON).toContain("20000026-0000-4000-8000-000000000000");
  expect(new Set(asked).size).toBeLessThan(3);
});

test("дерево: домен свернули, службу без сервера создал кто-то другой — в «Службах» она есть, когда их открыли", async ({
  page,
  openApp,
  stand,
}) => {
  await page.setViewportSize({ width: 1440, height: 1800 });
  await openApp(`#node=${HALL}&slice=all&group=folder`);
  const row = (name: string) => page.getByRole("treeitem", { name });
  await row("Службы").first().locator(".tw").click();
  await expect(row("SMS — охрана")).toHaveCount(1);
  await row("Домен 1").locator(".tw").click();
  await expect(row("SMS — охрана")).toHaveCount(0);

  // Места в дереве у такой службы нет: событие о ней приходит только тем, у кого домен открыт
  await create(stand, { kind: "sms", name: "Чужая служба", domainId: DOMAIN, properties: {} });
  await row("Домен 1").locator(".tw").click();
  await expect(row("Чужая служба")).toHaveCount(1);
});

for (const [name, at] of [
  ["Без записи", "slice=all&group=server"],
  ["Камеры без архива", "slice=arch"],
] as const)
  test(`дерево: хранилище камеры меняет кто-то другой — открытая группа «${name}» верна без перезагрузки`, async ({
    page,
    openApp,
    stand,
  }) => {
    await page.setViewportSize({ width: 1440, height: 1800 });
    await openApp(`#node=${DOMAIN}&${at}`);
    const row = (text: string) => page.getByRole("treeitem", { name: text });
    await row(name).first().locator(".tw").click();
    await expect(row("Кухня")).toHaveCount(1);
    await expect(row("Панорама — холл")).toHaveCount(0);

    const { items } = (await (await fetch(`${stand.url}/units?q=${encodeURIComponent("Панорама — холл")}`)).json()) as {
      items: Unit[];
    };
    await edit(stand, items[0]?.uid ?? "", { properties: { archiveId: null, recordMode: "none" } });
    const archiveId = "50000011-0000-4000-8000-000000000000";
    await edit(stand, "30000258-0000-4000-8000-000000000000", { properties: { archiveId, recordMode: "always" } });
    await expect(row("Панорама — холл")).toHaveCount(1, SOON);
    await expect(row("Кухня")).toHaveCount(0, SOON);
  });

test("дерево: домен создал и удалил кто-то другой — он есть в дереве и в выборе домена, потом его нет", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp();
  const row = page.getByRole("treeitem", { name: "Чужой домен" });
  const choice = page.locator("#domainPop").getByText("Чужой домен");
  const button = page.locator("#domainBtn");
  const { uid } = await create(stand, { kind: "domain", parentId: null, name: "Чужой домен", properties: {} });
  await expect(row).toHaveCount(1);
  await button.click();
  await expect(choice).toHaveCount(1);
  await page.keyboard.press("Escape");
  await remove(stand, uid);
  await expect(row).toHaveCount(0);
  await button.click();
  await expect(choice).toHaveCount(0);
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
