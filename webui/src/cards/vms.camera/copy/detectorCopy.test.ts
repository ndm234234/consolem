import { expect, test } from "vitest";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { copiedFields, copyTo, type Checks, type Recipient, type Source } from "./detectorCopy";
import type { FileCheck, ServerFacts } from "../../../form/detectors/passField";

const unit = (uid: string, properties: Record<string, unknown>, more: Partial<Unit> = {}) =>
  ({ uid, kind: "camera", name: uid, parentId: null, domainId: "dom", version: "1", properties, ...more }) as Unit;

const camera = unit("src", { vendor: "Axis", model: "P1", serverId: "s1" });
const smoke = unit(
  "d1",
  {
    builtin: false,
    detectorKind: "other",
    analyticsKind: "fireSmoke",
    enabled: false,
    fireTarget: "smoke",
    confirmFrames: 9,
    neuralNet: { file: "/m/fire.ann" },
    zone: { shape: "rect" },
    queueMax: 3,
  },
  { kind: "det", name: "Только дым", parentId: "src" },
);
// queueMax остался от другого вида: схема прячет его, сервер его не примет
const source: Source = {
  detector: smoke,
  camera,
  streams: [],
  fields: { properties: { queueMax: { "x-hidden": true }, fireTarget: {}, confirmFrames: {}, neuralNet: {} } },
};
const linux: ServerFacts = { uid: "s1", name: "Linux", os: "linux", devices: [] };
const windows: ServerFacts = { uid: "s2", name: "Win", os: "windows", devices: [] };
const to = (server: ServerFacts | null, more: Partial<Recipient> = {}): Recipient => ({
  camera: unit("to", { vendor: "Axis", model: "P1", serverId: server?.uid }),
  server,
  streams: [],
  detectors: [],
  ...more,
});
const asked: string[] = [];
const checks = (answer: FileCheck = { processors: ["cpu"] }): Checks => ({
  file: (server, path) => {
    asked.push(`${server.uid} ${path}`);
    return Promise.resolve(answer);
  },
  recognizerServer: () => Promise.resolve(undefined),
  valueText: (_, v) => String(v),
  problemText: () => "ошибка",
  refusalText: (r) => r.code,
  conflicts: undefined,
  offline: [],
});

test("переходят вид и настройки; зоны, «Включён» и поля чужого вида — нет", async () => {
  expect(copiedFields(source)).toEqual(["fireTarget", "confirmFrames", "neuralNet"]);
  asked.length = 0;
  const r = await copyTo(source, to(linux), checks());
  expect(r.create).toEqual({
    kind: "det",
    name: "Только дым",
    parentId: "to",
    properties: {
      detectorKind: "other",
      analyticsKind: "fireSmoke",
      fireTarget: "smoke",
      confirmFrames: 9,
      neuralNet: { file: "/m/fire.ann" },
    },
  });
  expect(r.skip).toEqual([]);
  expect(asked).toEqual(["s1 /m/fire.ann"]);
});

test("файл нейросети: Windows, нет файла, другой процессор — пропуск с причиной, детектор создаётся", async () => {
  asked.length = 0;
  const win = await copyTo(source, to(windows), checks());
  expect(win.create?.properties).not.toHaveProperty("neuralNet");
  expect(win.skip).toEqual([{ field: "neuralNet", why: { key: "windows", params: { srv: "Win" } } }]);
  // На Windows сервер не спрашивают
  expect(asked).toEqual([]);
  const none = await copyTo(source, to(linux), checks({ error: new Error("нет"), notFound: true }));
  expect(none.skip[0]?.why).toEqual({ key: "noFile", params: { file: "/m/fire.ann", srv: "Linux" } });
  const gpu = await copyTo(source, to(linux), checks({ processors: ["gpu"] }));
  expect(gpu.skip[0]?.why).toMatchObject({ key: "fileProc" });
});

test("такой же детектор у камеры — не меняется; тот же вид с другим именем — ещё один", async () => {
  const same = unit("x", { detectorKind: "other", analyticsKind: "fireSmoke" }, { kind: "det", name: "Только дым" });
  const other = { ...same, uid: "y", name: "Дым и огонь" };
  expect(await copyTo(source, to(linux, { detectors: [same] }), checks())).toEqual({
    skip: [],
    refuse: { key: "exists" },
    also: [],
  });
  const r = await copyTo(source, to(linux, { detectors: [other] }), checks());
  expect(r.also).toEqual(["Дым и огонь"]);
  expect(r.create).toBeDefined();
});

test("встроенный: только та же модель и с шаблоном камеры", async () => {
  const builtin = unit(
    "b",
    { builtin: true, template: "tmpl.motion", detectorKind: "motion", sensitivity: 20 },
    { kind: "det", name: "Свой" },
  );
  const cam = {
    ...camera,
    properties: {
      ...camera.properties,
      detectorOptions: [{ template: "tmpl.motion", name: "Движение", kind: "motion" }],
    },
  };
  const src: Source = { detector: builtin, camera: cam, streams: [], fields: { properties: { sensitivity: {} } } };
  const other = to(linux);
  other.camera = unit("to", { vendor: "Axis", model: "P2", serverId: "s1" });
  expect((await copyTo(src, other, checks())).refuse).toEqual({ key: "builtinModel", params: { model: "Axis P2" } });
  // Камера той же модели без такого шаблона — причина мастера
  expect((await copyTo(src, to(linux), checks())).refuse).toEqual({ text: "unable" });
  const fit = to(linux);
  fit.camera = {
    ...fit.camera,
    properties: { ...fit.camera.properties, detectorOptions: cam.properties["detectorOptions"] },
  };
  expect((await copyTo(src, fit, checks())).create?.properties).toEqual({
    detectorKind: "motion",
    builtin: true,
    template: "tmpl.motion",
    sensitivity: 20,
  });
});

test("поток — по роли или имени у получателя; списки другого домена не переходят", async () => {
  const stream = (uid: string, name: string, streamId: string) => unit(uid, { streamId }, { kind: "stream", name });
  const det = { ...smoke, properties: { detectorKind: "motion", stream: "sub", lists: ["l1"] } };
  const src: Source = { detector: det, camera, streams: [stream("s-a", "Второй", "sub")], fields: {} };
  const here = to(null, { streams: [stream("t-a", "Второй", "second")] });
  expect((await copyTo(src, here, checks())).create?.properties["stream"]).toBe("second");
  const none = await copyTo(src, to(null), checks());
  expect(none.skip).toEqual([{ field: "stream", why: { key: "noStream", params: { name: "Второй" } } }]);
  const far = to(null, { streams: here.streams });
  far.camera = { ...far.camera, domainId: "other" };
  expect((await copyTo(src, far, checks())).skip).toEqual([{ field: "lists", why: { key: "listsDomain" } }]);
});
