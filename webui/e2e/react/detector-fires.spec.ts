import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "../stand.ts";

// «Сработки на камере» у системы без journalSearch (запрос ngp 2026-12-15-105945Z, п. 1): параметры поиска журнала
// такая система отклоняет, сработки отбирает консоль
const NEURAL = "30000027-0002-4000-8000-000000000000"; // нейросетевой трекер
const SEARCH = ["q", "level", "levelNot", "kind", "kindNot", "actor", "actorNot", "deviceMatch", "around"];

interface Demo {
  reference: { capabilities: { features: string[] } };
}

test("без journalSearch лента сработок читает журнал без поиска и оставляет только сработки детектора", async ({
  page,
  stand,
}) => {
  const post = async (where: string, body: object) => {
    const res = await fetch(`${stand.url}${where}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    expect(res.status).toBe(200);
  };
  const fire = () => post("/test/events", { type: "unit.event", deviceId: NEURAL, eventId: "det.triggered" });
  const demo = JSON.parse(
    readFileSync(path.resolve(import.meta.dirname, "../../../api/fixtures/demo.json"), "utf8"),
  ) as Demo;
  const features = demo.reference.capabilities.features.filter((f) => f !== "journalSearch");
  await post("/test/reset", {
    fixture: "demo",
    freezeClock: false,
    fixturePatch: { reference: { capabilities: { features } } },
  });
  const { parentId } = (await (await fetch(`${stand.url}/units/${NEURAL}`)).json()) as { parentId: string };
  await fire();
  await fire();
  // Запись этого детектора, но не сработка
  await post("/test/events", {
    type: "journal.event",
    deviceId: NEURAL,
    event: { text: "другое", kind: "other", source: "det" },
  });

  // Сколько сработок за час у сервера по точному отбору
  const hour = new Date(Date.now() - 3_600_000).toISOString();
  const exact = `deviceId=${NEURAL}&deviceMatch=exact&kind=det.triggered&limit=200&from=${hour}`;
  const { items } = (await (await fetch(`${stand.url}/journal?${exact}`)).json()) as { items: unknown[] };
  expect(items.length).toBeGreaterThanOrEqual(2);

  const read: string[] = [];
  await page.route(
    (url) => url.pathname.endsWith("/journal"),
    async (route) => {
      const query = new URL(route.request().url()).searchParams;
      const extra = SEARCH.filter((name) => query.has(name));
      if (query.get("deviceId") === NEURAL) read.push(...query.keys());
      if (!extra.length) {
        // В отбор по deviceId входят и записи о камере: сработка с её uid — не сработка этого детектора
        const response = await route.fetch();
        const body = (await response.json()) as { items: { id: string; kind?: string; deviceId?: string }[] };
        const own = body.items.find((e) => e.kind === "det.triggered" && e.deviceId === NEURAL);
        if (own) body.items.unshift({ ...own, id: "ev-camera", deviceId: parentId });
        return route.fulfill({ response, json: body });
      }
      return route.fulfill({
        status: 422,
        contentType: "application/problem+json",
        body: JSON.stringify({ status: 422, code: "NOT_SUPPORTED", title: "Нет поиска", field: extra[0] }),
      });
    },
  );
  await page.goto(`${stand.url}/webui/dist/e2e/index.html#node=${NEURAL}`);
  const frames = page.getByRole("region", { name: "Сработки на камере" }).locator("[data-fires]");
  await expect(frames).toHaveAttribute("data-fires", String(items.length), { timeout: 15_000 });
  expect([...new Set(read)].sort()).toEqual(["deviceId", "from", "limit"]);
  // Новая сработка — из потока journal.event
  await fire();
  await expect(frames).toHaveAttribute("data-fires", String(items.length + 1));
});
