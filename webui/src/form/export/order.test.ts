import { expect, test } from "vitest";
import type { Export, ExportReference } from "../../core/api/gen/contract.schemas";
import {
  fromRequest,
  hadPassword,
  newOrder,
  numberProblems,
  parseTime,
  tabOfField,
  timeText,
  toRequest,
  type Order,
} from "./order";

const format = (id: string, kind: "video" | "frame", singleFile: "tracks" | "none" = "none") => ({
  id,
  kind,
  singleFile,
  codecs: ["source"],
  softTitles: id === "mkv",
  chapters: false,
  player: false,
  password: "zip" as const,
  entries: ["archive" as const],
});
const reference: ExportReference = {
  formats: [format("mkv", "video", "tracks"), format("jpg", "frame")],
  compression: [],
  resolutions: [],
  fpsDivisors: [1],
  titleFields: ["dateTime"],
  fonts: [{ id: "Inter", sizes: [12, 16] }],
  privacyModes: ["none"],
  destinations: ["download"],
  limits: {
    maxCameras: 16,
    maxPeriods: 32,
    maxTotalSec: 1,
    maxFileMbDefault: 4000,
    maxFileMbMax: 4000,
    maxActivePerUser: 4,
    keepSec: 1,
    linkTtlSec: 1,
    bookmarkPadSec: 30,
  },
};
const now = Date.parse("2026-12-08T10:00:00Z");
const all = () => true;
const order = newOrder({ cameras: [{ uid: "a" }, { uid: "b" }] }, reference, now);

test("запрос видео: только отличия от умолчания", () => {
  expect(toRequest(order, reference, () => false)).toEqual({
    mode: "video",
    cameras: [{ uid: "a" }, { uid: "b" }],
    format: "mkv",
    periods: [{ from: "2026-12-08T09:50:00.000Z", to: "2026-12-08T09:55:00.000Z" }],
  });
  const full = toRequest({ ...order, speed: 2, maxFileMb: 100, name: " " }, reference, all);
  expect(full).toMatchObject({ singleFile: true, quality: { speed: 2 }, special: { maxFileMb: 100 } });
  expect(full).not.toHaveProperty("name");
});

test("кадр: момент вместо отрезка, титры вшиты, качество потока не уходит", () => {
  const request = toRequest({ ...order, format: "jpg", codec: "h264", resolution: "640x360" }, reference, all);
  expect(request).toMatchObject({
    mode: "frame",
    at: "2026-12-08T09:50:00.000Z",
    quality: { resolution: "640x360" },
    titles: { overlay: "burned", font: { family: "Inter", size: 16 } },
  });
  expect(request.quality).not.toHaveProperty("codec");
  expect(request).not.toHaveProperty("periods");
});

test("повтор: заказ по запросу даёт тот же запрос", () => {
  const request = toRequest(
    { ...order, single: false, comment: "ДТП", titles: [], eventTitles: true, detectorIds: ["d"], privacy: "hide" },
    reference,
    all,
  );
  expect(toRequest(fromRequest(request, "", reference, now), reference, all)).toEqual(request);
});

test("повтор заказа без титров — без титров", () => {
  const request = toRequest({ ...order, titles: [] }, reference, all);
  expect(request).not.toHaveProperty("titles");
  expect(fromRequest(request, "", reference, now).titles).toEqual([]);
});

test("число уходит в заказ, как его ввели; негодное консоль называет сама", () => {
  const wrong = (more: Partial<Order>, has = all) =>
    numberProblems({ ...order, ...more }, reference, has).map((p) => p.field);
  expect(toRequest({ ...order, speed: 0.5, maxFps: 12.6, alpha: 150 }, reference, all)).toMatchObject({
    quality: { speed: 0.5, maxFps: 12.6 },
    titles: { backgroundAlpha: 150 },
  });
  expect(wrong({})).toEqual([]);
  expect(wrong({ speed: 1.5, maxFps: 12, alpha: 0, maxFileMb: 1 })).toEqual([]);
  expect([0, 0.5, Infinity].flatMap((speed) => wrong({ speed }))).toEqual(Array(3).fill("/quality/speed"));
  expect([0.4, 12.6].flatMap((maxFps) => wrong({ maxFps }))).toEqual(Array(2).fill("/quality/maxFps"));
  expect([0, 1.5, 4001].flatMap((maxFileMb) => wrong({ maxFileMb }))).toEqual(Array(3).fill("/special/maxFileMb"));
  expect([0.5, 101].flatMap((alpha) => wrong({ alpha }))).toEqual(Array(2).fill("/titles/backgroundAlpha"));
  expect(wrong({ alpha: 150, titles: [] }), "поле на экране и без титров").toEqual(["/titles/backgroundAlpha"]);
  // Что в заказ не уходит, то ему не мешает
  expect(wrong({ speed: 0, maxFps: 0.4, maxFileMb: 0, format: "jpg" })).toEqual([]);
  expect(wrong({ speed: 0, alpha: 150, titles: [] }, () => false)).toEqual([]);
});

test("был ли пароль: признак сервера, политика, старый сервер", () => {
  const was = (job: Partial<Export>, has = all) => hadPassword(job as Export, has);
  const enforced = { password: true } as NonNullable<Export["enforced"]>;
  expect([was({ hasPassword: true }), was({ enforced }), was({ hasPassword: false }), was({})]).toEqual([
    "yes",
    "yes",
    "no",
    "unknown",
  ]);
  expect(was({}, () => false)).toBe("no");
});

test("время текстом", () => {
  const ms = new Date(2026, 9, 26, 11, 12, 1).getTime();
  expect(timeText(ms)).toBe("26.10.2026 11:12:01");
  expect(parseTime(" 26.10.2026 11:12:01")).toBe(ms);
  expect(parseTime("26.10.2026 11:12")).toBe(ms - 1000);
  expect(["31.02.2026 10:00", "26.10.0026 11:12", "вчера"].map(parseTime)).toEqual([null, null, null]);
});

test("вкладка ошибки", () => {
  expect(["/titles/font", "/cameras/0/area", undefined].map(tabOfField)).toEqual(["titles", "main", "main"]);
  // Скорость и прореживание стоят на вкладке «Специальные опции»
  expect(["/quality/codec", "/quality/speed", "/quality/maxFps"].map(tabOfField)).toEqual([
    "quality",
    "special",
    "special",
  ]);
});
