import { expect, test } from "vitest";
import type { ExportReference } from "../../core/api/gen/contract.schemas";
import { fromRequest, newOrder, parseTime, tabOfField, timeText, toRequest } from "./order";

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

test("время текстом", () => {
  const ms = new Date(2026, 9, 26, 11, 12, 1).getTime();
  expect(timeText(ms)).toBe("26.10.2026 11:12:01");
  expect(parseTime(" 26.10.2026 11:12:01")).toBe(ms);
  expect(parseTime("26.10.2026 11:12")).toBe(ms - 1000);
  expect(["31.02.2026 10:00", "26.10.0026 11:12", "вчера"].map(parseTime)).toEqual([null, null, null]);
});

test("вкладка ошибки", () => {
  expect(["/titles/font", "/cameras/0/area", undefined].map(tabOfField)).toEqual(["titles", "main", "main"]);
});
