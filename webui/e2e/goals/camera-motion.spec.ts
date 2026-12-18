import { applyPlan, expect, test } from "./goal.ts";

// Цель пользователя: «камера пишет только по движению» (встреча 2026-12-17, пример Олега). Итог проверяем всей цепочкой
// на сервере, а не одним полем карточки: режим записи камеры, включённый детектор движения на ней, включённое правило
// «движение камеры → запись», и нет другого правила, которое пишет её без движения.

interface Target {
  include: { uid?: string }[];
  fromEvent?: boolean;
}
interface Rule {
  id: string;
  version: string;
  name: string;
  enabled: boolean;
  logOnly: boolean;
  start: string;
  triggers: { event?: string; target?: Target }[];
  steps: { type: string; action?: string; target?: Target }[];
}

const has = (t: Target | undefined, uid: string) => !!t?.include.some((x) => x.uid === uid);
const records = (r: Rule, uid: string) =>
  r.steps.some((s) => s.type === "unitAction" && s.action === "record" && (s.target?.fromEvent || has(s.target, uid)));
const byMotion = (r: Rule, uid: string) =>
  r.enabled &&
  !r.logOnly &&
  r.start === "event" &&
  r.triggers.some((t) => t.event === "motion" && has(t.target, uid)) &&
  records(r, uid);

test("камера пишет только по движению", async ({ page, api, go }) => {
  await api.need("patchUnit", "listRules", "createRule", "deleteObjects");
  const rules = async () => (await api.get<{ items: Rule[] }>("/rules")).items;
  // Камера с хранилищем, без детекторов и без второго хранилища: цепочку консоль строит целиком
  const cam = (await api.units("implements=vms.camera/1&noDetector=true&limit=200")).find(
    (u) =>
      typeof u.properties["archiveId"] === "string" &&
      u.properties["recordMode"] !== "motion" &&
      !(u.properties["extraArchives"] as unknown[] | undefined)?.length &&
      !u.parentId?.startsWith("unalloc:"),
  );
  api.absent(!cam, "нет камеры с хранилищем, без детекторов и второго хранилища");
  if (!cam) return;
  // Каталог правил системы: «по движению» — это событие motion камеры и «Записывать» до конца события. Без них сервер
  // правило не создаёт, и консоль пишет «Запись не начнётся» (так задуман набор one-domain): цели на этой системе нет
  const kind = (await api.kinds()).find((k) => k.kind === cam.kind);
  const record = kind?.actions?.find((a) => a.id === "record");
  const lacks = [
    ...(kind?.events?.some((e) => e.id === "motion") ? [] : ["событие motion камеры"]),
    ...(record?.params?.properties?.["duration"]?.enum?.includes("event") ? [] : ["«Записывать» до конца события"]),
    ...((await api.reference()).ruleTargets?.fromEvent ? [] : ["цель «объект события»"]),
  ];
  api.absent(lacks.length > 0, `в каталоге правил системы нет: ${lacks.join(", ")}`);

  // Уборка идёт с конца: сначала вернуть режим записи, потом снять то, что консоль создала для этой камеры
  const children = () => api.units(`parentId=${encodeURIComponent(cam.uid)}&limit=200`);
  await api.removeNew(
    "детекторы камеры",
    children,
    (u) => u.uid,
    () => true,
    (fresh) => api.deleteObjects(fresh.map((u) => ({ id: u.uid, version: u.version }))),
  );
  await api.removeNew(
    "правила камеры",
    rules,
    (r) => r.id,
    (r) => r.triggers.some((t) => has(t.target, cam.uid)),
    (fresh) => api.deleteObjects(fresh.map((r) => ({ id: r.id, version: r.version }))),
  );
  await api.keep(cam.uid, ["recordMode"]);

  await go(`#node=${encodeURIComponent(cam.uid)}&tab=rec`);
  const storages = page.getByRole("region", { name: "Хранилища и запись" });
  await storages.getByLabel("Режим записи").first().selectOption({ label: "По движению" });
  expect(await applyPlan(page), "режим записи попал в план").toBe(true);
  // Консоль сама называет, почему запись не начнётся: это и есть ответ пользователю, его — в текст провала
  const why = storages.getByRole("row").filter({ hasText: "Запись не начнётся" });
  const warning = (await why.count()) ? ` Консоль: «${(await why.first().innerText()).trim()}»` : "";

  // Цепочка на сервере. Правило и детектор сервер может создать чуть позже ответа (событие entity.created)
  await expect
    .poll(async () => (await api.unit(cam.uid)).properties["recordMode"], { message: "камера: режим записи" })
    .toBe("motion");
  await expect
    .poll(
      async () =>
        (await children())
          .filter(
            (u) => u.kind === "det" && u.properties["detectorKind"] === "motion" && u.properties["enabled"] !== false,
          )
          .map((d) => d.name),
      { message: `на камере есть включённый детектор движения.${warning}` },
    )
    .not.toEqual([]);
  await expect
    .poll(async () => (await rules()).filter((r) => byMotion(r, cam.uid)).map((r) => r.name), {
      message: `включённое правило «движение камеры → запись».${warning}`,
    })
    .not.toEqual([]);
  const otherwise = (await rules()).filter(
    (r) =>
      r.enabled &&
      !byMotion(r, cam.uid) &&
      r.steps.some((s) => s.type === "unitAction" && s.action === "record" && has(s.target, cam.uid)),
  );
  expect(
    otherwise.map((r) => r.name),
    "нет правила, которое пишет камеру без движения",
  ).toEqual([]);
  await expect(storages.getByText("запускает запись, пока детектор видит движение")).toBeVisible();
});
