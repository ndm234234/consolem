import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../stand.ts";

// Unit.writable называет поля объекта, которые сервер даёт менять сейчас (api/openapi.json): остальное консоль только
// показывает. Наш сервер разрешает всё, поэтому пропуск виден лишь на чужом: прогон на бэкенде NGP 2026-12-25 нашёл
// около 80 полей, правку которых сервер потом отклонял. Здесь каждый объект отвечает writable: [], и сценарий обходит
// вкладки карточки каждого вида: поле, которое осталось открытым, меняет и смотрит, встала ли правка в план.
test.use({ ui: "new" });

interface Unit {
  uid: string;
  kind: string;
  name: string;
  properties?: Record<string, unknown>;
}
const PARTS = Number(process.env["PARTS"] ?? 6);
/** Не свойства объекта, а операции — их право называет не writable: перенос к камере, папки, сервер записи, команда
 * «уровень журнала». */
const OPERATIONS = /· (Камера|Добавить в папку|Приёмник|Уровень журнала)$/;
const FIELDS = "input:not([type=file]):not([type=search]), select, textarea, [role=switch], button[aria-pressed]";
/** Поиск, отбор и вид списка — не поля объекта; отметка строки (.ts-chk) тоже. Строки таблицы одинаковы: хватает первых двух */
const VIEW = ".toolbar, [role=toolbar], [role=search], .bk-pager, .pager, tbody tr:nth-child(n + 3), .ts-chk";
const LOOK =
  /…$|Показать на кадре|В избранно|панель|Отметить|Выбрать все|Горячие клавиши|На странице|(ишут|Нет в системе|Все).*\d$/;

/** Элемент страницы: типов браузера у сценариев нет (tsconfig.node.json). */
interface El {
  localName: string;
  textContent: string;
  value: string;
  placeholder?: string;
  labels?: ArrayLike<El> | null;
  options: Iterable<{ disabled: boolean; value: string }>;
  ownerDocument: { getElementById: (id: string) => El | null };
  matches: (selector: string) => boolean;
  closest: (selector: string) => El | null;
  checkVisibility: () => boolean;
  getAttribute: (name: string) => string | null;
}
/** Открытые поля экрана: номер среди FIELDS и «блок · подпись». */
const openFields = (all: unknown[], view: string) =>
  (all as El[]).flatMap((el, i): [number, string][] => {
    const shut = el.matches(":disabled, [readonly], [aria-disabled=true]") || el.closest(`${view}, [inert]`);
    if (shut || !el.checkVisibility()) return [];
    const by = (el.getAttribute("aria-labelledby") ?? "")
      .split(" ")
      .map((id) => el.ownerDocument.getElementById(id)?.textContent ?? "")
      .join(" ")
      .trim();
    const names = [el.getAttribute("aria-label"), el.labels?.[0]?.textContent, by, el.textContent, el.placeholder];
    const block = el.closest("[role=region], section")?.getAttribute("aria-label") ?? "";
    return [[i, `${block} · ${(names.find(Boolean) ?? "").trim().slice(0, 60)}`]];
  });

/** Сервер разрешает менять только поля writable: у всех объектов или у объектов only. set — свойства, которых стенд не примет. */
async function closeAll(page: Page, writable: string[], only?: string[], set?: Record<string, unknown>) {
  const close = (x: unknown) => {
    if (x === null || typeof x !== "object" || !("uid" in x)) return x;
    if (only && !only.includes(String(x.uid))) return x;
    return { ...x, writable, ...(set && "properties" in x && { properties: { ...(x.properties as object), ...set } }) };
  };
  await page.route(
    (url) => /^\/units(\/[^/]+)?$/.test(url.pathname),
    async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      const response = await route.fetch({ maxRetries: 2 });
      if (!response.ok()) return route.fulfill({ response });
      const body = (await response.json()) as { items?: unknown[] };
      return route.fulfill({
        response,
        json: body.items ? { ...body, items: body.items.map(close) } : close(body),
      });
    },
  );
}

/** Изменить поле, как человек. false — выбрать не из чего. */
async function change(field: Locator): Promise<boolean> {
  const quick = { timeout: 1_500 };
  const tag = await field.evaluate((x) => (x as unknown as El).localName);
  const type = (await field.getAttribute("type")) ?? "";
  if (tag === "select") {
    const other = await field.evaluate((x) => {
      const { options, value } = x as unknown as El;
      return [...options].find((o) => !o.disabled && o.value !== value)?.value ?? null;
    });
    if (other === null) return false;
    await field.selectOption(other, quick);
  } else if (tag !== "input" && tag !== "textarea") await field.click(quick);
  else if (type === "checkbox" || type === "radio") await field.click(quick);
  else if (type === "range") await field.press("ArrowLeft", quick);
  else {
    const now = await field.inputValue();
    const next = type === "color" ? "#112233" : /^\d+$/.test(now) ? String(Number(now) + 1) : `${now}7`;
    await field.fill(next, quick);
    await field.blur();
  }
  return true;
}

/** Поля открытой вкладки, которые дали правку. */
async function edited(page: Page, tab: string): Promise<string[]> {
  const main = page.locator("main");
  const waiting = main.getByText(/^Не применено:/);
  for (const all of await main.getByRole("button", { name: "Развернуть всё", exact: true }).all())
    await all.click({ timeout: 1_000 }).catch(() => undefined);
  // Поля поддетектора — внутри его строки
  const sub = main.locator(".dw-sub-t[aria-expanded=false]:visible").first();
  if (await sub.count()) await sub.click();
  await page.waitForTimeout(200);
  const fields = main.locator(FIELDS);
  const open = await fields.evaluateAll(openFields, VIEW);
  const found: string[] = [];
  const seen = new Set<string>();
  for (const [i, label] of open) {
    if (seen.has(label) || OPERATIONS.test(label) || LOOK.test(label)) continue;
    seen.add(label);
    const done = await change(fields.nth(i)).catch(() => null);
    if (done === null) found.push(`${tab} › ${label}: поле открыто, но сценарий его не изменил`);
    if (!done) continue;
    await page.waitForTimeout(100);
    if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
    if (!(await waiting.count())) continue;
    found.push(`${tab} › ${label}`);
    await main.getByRole("button", { name: "Сбросить", exact: true }).first().click();
    await expect(waiting).toHaveCount(0);
  }
  return found;
}

/** Все вкладки карточки объекта. */
async function walkCard(page: Page, url: string, unit: Unit): Promise<string[]> {
  const main = page.locator("main");
  await page.goto("about:blank");
  await page.goto(`${url}/#node=${unit.uid}`);
  await expect(main).toContainText(unit.name);
  await expect(main.locator("[aria-busy=true]")).toHaveCount(0);
  // Карточка — отдельный файл сборки: пока он читается, под шапкой только заметки
  await expect(main.locator(".sc > :not([role=note])")).not.toHaveCount(0);
  const tabs = page.locator(".tabs .tab:visible, main [role=tab]:visible");
  const found: string[] = [];
  // Вкладки появляются, когда карточка дочитала своё: ждём, пока их число постоит
  let count = -1;
  for (let same = 0; same < 4;) {
    await page.waitForTimeout(100);
    const now = await tabs.count();
    same = now === count ? same + 1 : 0;
    count = now;
  }
  for (let i = 0; i < Math.max(count, 1); i++) {
    const tab = tabs.nth(i);
    const name = count ? (await tab.innerText()).replace(/\s+/g, " ") : "";
    // Правила — не поля объекта: writable их не называет
    if (/^Автоматизация/.test(name)) continue;
    if (count) {
      if (!(await tab.isEnabled())) continue;
      await tab.click();
      await page.waitForTimeout(300);
    }
    found.push(...(await edited(page, name)));
  }
  return found.map((f) => `${unit.kind} «${unit.name}» › ${f}`);
}

for (let part = 0; part < PARTS; part++)
  test(`сервер закрыл все поля — карточка их не меняет, часть ${part + 1}`, async ({ page, openApp, stand }) => {
    test.setTimeout(180_000);
    const list = await (await fetch(`${stand.url}/units?limit=1000`)).json();
    const { items, nextCursor } = list as { items: Unit[]; nextCursor?: string | null };
    expect(nextCursor ?? null, "набор больше одной страницы: читайте все").toBeNull();
    // По одному объекту каждого вида, у детекторов — каждого типа: их берёт сервер, новый попадает сюда сам
    const typeOf = ({ kind, properties: p }: Unit) => [kind, p?.["detectorKind"], p?.["analyticsKind"]].join("/");
    const first = new Map(items.toReversed().map((u) => [typeOf(u), u]));
    const units = [...first.values()].filter((_, i) => i % PARTS === part);
    expect(units.length).toBeGreaterThan(0);
    await closeAll(page, []);
    await openApp();
    const found: string[] = [];
    for (const unit of units) found.push(...(await walkCard(page, stand.url, unit)));
    expect(found).toEqual([]);
  });

const id = (head: string) => `${head}-4000-8000-000000000000`;
const DETECTOR = id("30000016-0000");
const NEURAL = id("30000027-0002");
const CAMERA = id("30000043-0000");
const TURNING = id("30000041-0000");
const TRACKER = id("30000027-0001");
const VOLUME = id("60000001-0000");
const TITLES = id("30000082-0000");

// Открыто одно поле: раздел, который открывается целиком, дал бы править и соседние
const ONE: [name: string, uid: string, field: string, label: RegExp][] = [
  ["детектор", DETECTOR, "sensitivity", /· Чувствительность/],
  ["поддетектор", DETECTOR, "classes", / · (Человек|Машина|Велосипед)/],
  ["нейродетектор", NEURAL, "confidence", /· Уверенность нейросети/],
  ["камера, срок хранения", CAMERA, "retentionDays", /· Срок, дней/],
  ["камера, дополнительные хранилища", CAMERA, "extraArchives", /Хранилища и запись · /],
  ["камера, поворотное устройство", TURNING, "ptzEnabled", /· Включить/],
  ["том", VOLUME, "writeStopped", /· .*(чтени|запис)/i],
  ["титры", TITLES, "overlayFont", /· Шрифт/],
];
for (const [name, uid, field, label] of ONE)
  test(`сервер открыл одно поле — остальные закрыты: ${name}, ${field}`, async ({ page, openApp, stand }) => {
    const unit = (await (await fetch(`${stand.url}/units/${uid}`)).json()) as Unit;
    await closeAll(page, [field]);
    await openApp();
    const found = await walkCard(page, stand.url, unit);
    expect(found.filter((x) => !label.test(x))).toEqual([]);
    expect(found.length, "открытое поле не меняется").toBeGreaterThan(0);
  });

test("сервер открыл часть полей — остальные закрыты: детектор", async ({ page, openApp }) => {
  await closeAll(page, ["name", "sensitivity"]);
  await openApp(`#node=${DETECTOR}`);
  const main = page.locator("main");
  await expect(main.getByLabel(/^Чувствительность/)).toBeEnabled();
  await expect(main.getByLabel(/^Имя/).first()).toBeEnabled();
  await expect(main.getByLabel(/^Тип/)).toBeDisabled();
  await expect(main.getByRole("switch", { name: /^Включён/ }).first()).toHaveAttribute("aria-disabled", "true");
  // Серое поле без причины похоже на сбой: карточка и кадр говорят, что его закрыл сервер
  await expect(main.getByRole("note")).toContainText("Сервер не даёт менять часть полей этого объекта");
  await expect(main.getByText("Сервер не даёт менять зоны и линии этого детектора.")).toBeVisible();
  await expect(main.getByText("Чтобы изменить зону или линию")).toHaveCount(0);
});

test("сервер открыл часть полей — остальные закрыты: том", async ({ page, openApp }) => {
  await closeAll(page, ["writeStopped", "encrypted", "encryptionKey"]);
  await openApp(`#node=${VOLUME}`);
  const main = page.locator("main");
  await expect(main.getByRole("switch", { name: /^Шифровать/ })).not.toHaveAttribute("aria-disabled", "true");
  await expect(main.getByLabel("Диск", { exact: true })).toBeDisabled();
  await expect(main.getByLabel("Размер", { exact: true })).toBeDisabled();
});

test("сервер открыл часть полей — остальные закрыты: титры", async ({ page, openApp }) => {
  await closeAll(page, ["overlayFont"]);
  await openApp(`#node=${TITLES}&tab=overlay`);
  const main = page.locator("main");
  await expect(main.getByLabel("Шрифт", { exact: true })).toBeEnabled();
  await expect(main.getByLabel("Слова начала чека")).toBeDisabled();
  await expect(main.getByRole("textbox", { name: "Слово" }).first()).toBeDisabled();
});

const patch = async (url: string, uid: string, properties: Record<string, unknown>) => {
  const { version } = (await (await fetch(`${url}/units/${uid}`)).json()) as { version: string };
  const res = await fetch(`${url}/units/${uid}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/merge-patch+json", "If-Match": `"${version}"` },
    body: JSON.stringify({ properties }),
  });
  expect(res.ok, await res.text()).toBe(true);
};
/** Открыть объект заново. openApp сбрасывает стенд, поэтому данные меняют после него. */
async function openUnit(page: Page, url: string, uid: string, tail = "") {
  await page.goto("about:blank");
  await page.goto(`${url}/#node=${uid}${tail}`);
}
const waiting = (page: Page) => page.locator("main").getByText(/^Не применено:/);

for (const closed of [false, true])
  test(`рейка детектора на кадре, открыт поддетектор: ${closed ? "закрытую не двигают" : "двигают"}`, async ({
    page,
    openApp,
    stand,
  }) => {
    const rod = (x: number, y: number) => ({ heightM: 1.7, points: [[x, y], [x, y - 0.3]] }); // prettier-ignore
    const levelingRods = [rod(0.2, 0.9), rod(0.5, 0.6), rod(0.8, 0.9)];
    await openApp();
    await patch(stand.url, TRACKER, { objectCalibration: true, levelingRods });
    // Закрыт только детектор: у поддетектора поля открыты
    if (closed) await closeAll(page, [], [TRACKER]);
    await openUnit(page, stand.url, TRACKER);
    await page.getByRole("tab", { name: /Поддетекторы/ }).click();
    await page.locator(".dw-sub-t").first().click();
    const box = await page.locator('[data-hit="rod:0"]').boundingBox();
    if (!box) throw new Error("рейки на кадре нет");
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 60, y, { steps: 4 });
    await page.mouse.up();
    if (closed) await expect(waiting(page)).toHaveCount(0);
    else await expect(waiting(page).first()).toBeVisible();
  });

test("файл нейросети не для этого процессора: поле закрыто — сменить процессор консоль не предлагает", async ({
  page,
  openApp,
}) => {
  const file = "/opt/AxxonSoft/AxxonOne/Models/vehicle_v2.ann";
  await closeAll(page, [], [NEURAL], { neuralNet: { file, processor: "cpu" } });
  await openApp(`#node=${NEURAL}`);
  const problem = page.getByRole("alert").filter({ hasText: "работает только на GPU NVIDIA, NPU Intel" });
  await expect(problem).toBeVisible();
  await expect(problem.getByRole("button")).toHaveCount(0);
});

test("камера закрыта: «Сбросить к умолчаниям» не предлагает ни одной правки", async ({ page, openApp, stand }) => {
  await openApp();
  await patch(stand.url, CAMERA, { streamsMode: "device" });
  await closeAll(page, []);
  await openUnit(page, stand.url, CAMERA, "&tab=gen");
  await page.locator("main").getByRole("button", { name: "Ещё", exact: true }).first().click();
  await page.getByRole("menuitem", { name: "Сбросить к умолчаниям…" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Закрыть", exact: true }).last()).toBeVisible();
  await expect(dialog.getByRole("row")).toHaveCount(0);
});

for (const closed of [false, true])
  test(`вход включают, ${closed ? "канал закрыт: его правки в плане нет" : "канал открыт: он в плане"}`, async ({
    page,
    openApp,
    stand,
  }) => {
    await openApp();
    const read = async (path: string) => await (await fetch(`${stand.url}/units${path}`)).json();
    const channel = (await read(`/${id("30000072-0000")}`)) as Unit;
    const { items } = (await read(`?parentId=${channel.uid}&limit=100`)) as { items: Unit[] };
    const input = items.find((u) => u.kind === "sensor");
    if (!input) throw new Error("входа у канала нет");
    for (const unit of [channel, ...items]) await patch(stand.url, unit.uid, { enabled: false });
    if (closed) await closeAll(page, [], [channel.uid]);
    await openUnit(page, stand.url, input.uid);
    const on = page.locator("main").getByRole("switch").first();
    await expect(on).toHaveAttribute("aria-checked", "false");
    await on.click();
    await page.getByRole("button", { name: /^Показать план/ }).click();
    // Заголовок и строка на каждую правку
    await expect(page.getByRole("dialog").getByRole("row")).toHaveCount(closed ? 2 : 3);
  });

test("сервер закрыл все поля — карточка говорит почему; открыл все — не говорит", async ({ page, openApp, stand }) => {
  const note = page.locator("main").getByText("Сервер не даёт менять поля этого объекта");
  await openApp(`#node=${DETECTOR}`);
  await expect(page.locator("main").getByText("Чтобы изменить зону или линию")).toBeVisible();
  await expect(note).toHaveCount(0);
  await closeAll(page, []);
  await openUnit(page, stand.url, DETECTOR);
  await expect(note).toBeVisible();
});
