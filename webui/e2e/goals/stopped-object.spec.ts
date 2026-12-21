import { expect, test, type Unit, wait } from "./goal.ts";

// Цель пользователя: «на двух камерах без видеоаналитики система сама замечает, что человек или предмет остановился и
// долго стоит; на любой из двух камер она пишет видео и показывает тревогу». Итог на сервере — о каждой камере: включённый
// детектор и включённое правило «запись и тревога», которое этот детектор запускает один, без событий другой камеры.

interface Rule {
  id: string;
  version: string;
  enabled: boolean;
  logOnly: boolean;
  start: string;
  whenLogic?: string;
  triggers: { event?: string; match?: { detector?: string }; target?: { include: { uid?: string }[] } }[];
  steps: { type: string; action?: string; target?: { fromEvent?: boolean } }[];
}

const hears = (t: Rule["triggers"][number], camera: Unit) => !!t.target?.include.some((x) => x.uid === camera.uid);
/** Правило запускает одно событие этого детектора: оно у правила единственное или хватает любого. */
const startedBy = (r: Rule, camera: Unit, detector: Unit) =>
  r.enabled &&
  !r.logOnly &&
  r.start === "event" &&
  (r.triggers.length === 1 || r.whenLogic === "any") &&
  r.triggers.some((t) => t.event === "other" && t.match?.detector === detector.uid && hears(t, camera)) &&
  ["record", "alarm"].every((id) =>
    r.steps.some((s) => s.type === "unitAction" && s.action === id && s.target?.fromEvent),
  );

test("две камеры: объект остановился на любой из них — запись и тревога", async ({ page, api, go }) => {
  await api.need("createUnits", "listRules", "createRule", "deleteObjects");
  const kinds = await api.kinds();
  const analytics = kinds.find((k) => k.kind === "det")?.schema?.properties?.["analyticsKind"] as
    { enum?: string[] } | undefined;
  api.absent(!analytics?.enum?.includes("stoppedObject"), "в системе нет детектора остановившегося объекта");
  api.absent(!(await api.reference()).ruleTargets?.fromEvent, "в каталоге правил системы нет цели «объект события»");
  // Камера, на которой цель возможна: каталог её вида знает событие и оба действия, сама она включена и на связи, её
  // сервер — тоже (мастер отмечает только такие). Имени нет в именах других камер: в мастере камеру ищут по имени
  const able = new Set(
    kinds
      .filter((k) => k.events?.some((e) => e.id === "other"))
      .filter((k) => ["record", "alarm"].every((id) => k.actions?.some((a) => a.id === id)))
      .map((k) => k.kind),
  );
  const cameras = await api.units("implements=vms.camera/1&limit=200");
  const servers = await api.units("implements=vms.server/1&limit=200");
  const offline = new Set(servers.filter((s) => s.status?.link === "offline").map((s) => s.uid));
  const free = (await api.units("implements=vms.camera/1&noDetector=true&limit=200")).filter(
    (c) =>
      able.has(c.kind) &&
      c.properties["enabled"] !== false &&
      c.status?.link !== "offline" &&
      !offline.has(String(c.properties["serverId"])) &&
      !c.parentId?.startsWith("unalloc:") &&
      !cameras.some((x) => x.uid !== c.uid && x.name.includes(c.name)),
  );
  const pair = free.flatMap((c) => {
    const second = free.find((x) => x.uid !== c.uid && x.domainId === c.domainId);
    return second ? [[c, second]] : [];
  })[0];
  api.absent(!pair, "нет двух камер одного домена, которые включены, на связи и без детекторов");
  if (!pair) return;

  const children = (camera: Unit) => api.units(`kind=det&parentId=${encodeURIComponent(camera.uid)}&limit=200`);
  const rules = async () => (await api.get<{ items: Rule[] }>("/rules")).items;
  // Уборка идёт с конца: правила уходят первыми, пока их события ещё называют камеру и детектор
  await api.removeNew(
    "детекторы двух камер",
    async () => (await Promise.all(pair.map(children))).flat(),
    (u) => u.uid,
    () => true,
    (fresh) => api.deleteObjects(fresh.map((u) => ({ id: u.uid, version: u.version }))),
  );
  await api.removeNew(
    "правила двух камер",
    rules,
    (r) => r.id,
    (r) => r.triggers.some((t) => t.event === "other" && pair.some((c) => hears(t, c))),
    (fresh) => api.deleteObjects(fresh.map((r) => ({ id: r.id, version: r.version }))),
  );

  await go();
  await page
    .getByRole("button", { name: /^Детекторы/ })
    .first()
    .click();
  await page.getByRole("main").getByRole("button", { name: "Добавить детекторы" }).first().click();
  const wizard = page.getByRole("dialog", { name: "Добавить детекторы" });
  const next = () => wizard.getByRole("button", { name: "Далее" }).click();
  await wizard.getByRole("radio", { name: /^Детектор остановившегося объекта/ }).check();
  await next();
  for (const { name } of pair) {
    await wizard.getByPlaceholder("Имя, IP, модель, сервер…").fill(name);
    await wizard.getByRole("checkbox", { name }).check();
  }
  await next();
  await next();
  await wizard.getByRole("radio", { name: /^Записывать и поднять тревогу/ }).check();
  await next();
  await page.getByRole("button", { name: /^Создать 2 детектора и / }).click();
  await expect(page.getByText("Создано 2 детектора")).toBeVisible({ timeout: wait(15_000) });

  for (const camera of pair) {
    const enabled = async () => (await children(camera)).filter((d) => d.properties["enabled"] !== false);
    await expect
      .poll(async () => (await enabled()).map((d) => d.properties["analyticsKind"]), {
        message: `«${camera.name}»: включённый детектор остановившегося объекта`,
      })
      .toEqual(["stoppedObject"]);
    const [detector] = await enabled();
    if (!detector) return;
    await expect
      .poll(async () => (await rules()).filter((r) => startedBy(r, camera, detector)).length, {
        message: `«${camera.name}»: одно правило «запись и тревога», которое детектор запускает один`,
      })
      .toBe(1);
  }
});
