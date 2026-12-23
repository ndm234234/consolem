import type { Page } from "@playwright/test";
import { type Api, applyPlan, expect, test, type Unit, wait } from "./goal.ts";

// Цели пользователя о нагрузке на сервер (проход за человека 2026-12-23): детектор считает по второму потоку камеры и по
// уменьшенному кадру. Имя потока и подпись ширины кадра — с сервера: в другой системе они свои.

const WIDTH = 640;

interface Field {
  enum?: unknown[];
  "x-enum-labels"?: Record<string, { text?: string } | string>;
}

/** Подпись ширины кадра в списке «Сжатие кадра». Детектор без этого поля — цели на этой системе нет. */
async function widthLabel(api: Api, analytics: string) {
  const schema = (await api.kinds()).find((k) => k.kind === "det")?.schema?.properties as
    Record<string, Field> | undefined;
  api.absent(!schema?.["analyticsKind"]?.enum?.includes(analytics), `в системе нет детектора ${analytics}`);
  const label = schema?.["frameWidth"]?.["x-enum-labels"]?.[String(WIDTH)];
  api.absent(!label || !schema["stream"], "у детектора нет потока или ширины кадра");
  return (typeof label === "string" ? label : label?.text) ?? "";
}

/** Второй поток камеры: части камеры с профилем vms.stream/1. */
async function secondStream(api: Api, camera: string) {
  const own = await api.units(`implements=vms.stream/1&parentId=${encodeURIComponent(camera)}&limit=200`);
  const second = own.find((s) => s.properties["streamId"] !== "main");
  return own.length > 1 && second ? { id: String(second.properties["streamId"]), name: second.name } : undefined;
}

/** Камеры, сервер которых на связи: без связи он правку не применит. */
async function reachable(api: Api) {
  const cameras = await api.units("implements=vms.camera/1&limit=200");
  const servers = await api.units("implements=vms.server/1&limit=200");
  const on = new Set(servers.filter((s) => s.status?.link !== "offline").map((s) => s.uid));
  return cameras.filter((c) => on.has(String(c.properties["serverId"])) && !c.parentId?.startsWith("unalloc:"));
}

/** Карточка детектора после перезагрузки показывает то же, что хранит сервер. */
async function shown(page: Page, stream: string, width: string) {
  const main = page.getByRole("main");
  const selected = (label: string) =>
    main.getByLabel(label, { exact: true }).getByRole("option", { selected: true, includeHidden: true });
  await expect(selected("Поток")).toHaveText(stream);
  await expect(selected("Сжатие кадра")).toHaveText(width);
}

// Цель пользователя: «нейросетевой трекер камеры перегружает сервер; пусть берёт второй поток и сильнее уменьшает кадр».

test("нейросетевой трекер: второй поток и уменьшенный кадр", async ({ page, api, go }) => {
  await api.need("patchUnit");
  const width = await widthLabel(api, "neural");
  const cameras = new Set((await reachable(api)).map((c) => c.uid));
  const heavy = (await api.units("implements=vms.detector/1&limit=200")).filter(
    (d) =>
      d.properties["analyticsKind"] === "neural" &&
      d.properties["enabled"] !== false &&
      (d.properties["stream"] ?? "main") === "main" &&
      d.properties["frameWidth"] !== WIDTH &&
      !d.writable &&
      cameras.has(d.parentId ?? ""),
  );
  const found: { tracker: Unit; stream: { id: string; name: string } }[] = [];
  for (const tracker of heavy) {
    const stream = await secondStream(api, tracker.parentId ?? "");
    if (stream) found.push({ tracker, stream });
  }
  const [first] = found;
  api.absent(!first, "нет нейросетевого трекера на основном потоке у камеры с двумя потоками");
  if (!first) return;
  const { tracker, stream } = first;
  await api.keep(tracker.uid, ["stream", "frameWidth"]);

  await go(`#node=${encodeURIComponent(tracker.parentId ?? "")}`);
  const main = page.getByRole("main");
  await main.getByRole("button", { name: "Детекторы", exact: true }).click();
  await main.getByRole("link", { name: tracker.name, exact: true }).first().click();
  await main.getByRole("heading", { name: /^Тонкая настройка/ }).click();
  await main.getByLabel("Поток", { exact: true }).selectOption({ label: stream.name });
  await main.getByLabel("Сжатие кадра", { exact: true }).selectOption({ label: width });
  expect(await applyPlan(page), "поток и ширина кадра попали в план").toBe(true);

  await expect
    .poll(async () => (await api.unit(tracker.uid)).properties, { message: "трекер на сервере" })
    .toEqual({ ...tracker.properties, stream: stream.id, frameWidth: WIDTH });
  await go(`#node=${encodeURIComponent(tracker.uid)}`);
  await shown(page, stream.name, width);
});

// Цель пользователя: «у камеры собирается очередь; пусть система считает людей, по второму потоку и уменьшенному кадру».

test("новый детектор очереди: второй поток и уменьшенный кадр", async ({ page, api, go }) => {
  await api.need("createUnits", "deleteObjects");
  const width = await widthLabel(api, "queue");
  const detectors = (camera: string) => api.units(`kind=det&parentId=${encodeURIComponent(camera)}&limit=200`);
  const found: { camera: Unit; stream: { id: string; name: string } }[] = [];
  for (const camera of await reachable(api)) {
    if (camera.properties["enabled"] === false || camera.status?.link === "offline") continue;
    const stream = await secondStream(api, camera.uid);
    if (!stream || (await detectors(camera.uid)).some((d) => d.properties["analyticsKind"] === "queue")) continue;
    found.push({ camera, stream });
    break;
  }
  const [first] = found;
  api.absent(!first, "нет камеры с двумя потоками без детектора очереди");
  if (!first) return;
  const { camera, stream } = first;
  const before = new Set((await detectors(camera.uid)).map((d) => d.uid));
  await api.removeNew(
    "детектор очереди",
    () => detectors(camera.uid),
    (d) => d.uid,
    () => true,
    (fresh) => api.deleteObjects(fresh.map((d) => ({ id: d.uid, version: d.version }))),
  );

  await go(`#node=${encodeURIComponent(camera.uid)}&tab=det`);
  await page.getByRole("main").getByRole("button", { name: "Детектор", exact: true }).click();
  const wizard = page.getByRole("dialog");
  const next = () => wizard.getByRole("button", { name: "Далее" }).click();
  await wizard.getByRole("radio", { name: /^Детектор очереди/ }).check();
  await wizard.getByLabel("Поток камеры", { exact: true }).selectOption({ label: stream.name });
  await next();
  await wizard.getByLabel("Сжатие кадра", { exact: true }).selectOption({ label: width });
  await next();
  await wizard.getByRole("radio", { name: /^Ничего не делать/ }).check();
  await next();
  await page.getByRole("button", { name: "Создать 1 детектор" }).click();
  await expect(page.getByText("Создан 1 детектор")).toBeVisible({ timeout: wait(15_000) });

  const made = async () => (await detectors(camera.uid)).filter((d) => !before.has(d.uid));
  await expect
    .poll(async () => (await made()).map((d) => d.properties), { message: "один новый детектор очереди" })
    .toMatchObject([
      { detectorKind: "other", analyticsKind: "queue", enabled: true, stream: stream.id, frameWidth: WIDTH },
    ]);
  const [queue] = await made();
  if (!queue) return;
  await go(`#node=${encodeURIComponent(queue.uid)}`);
  await shown(page, stream.name, width);
});
