import { expect, test } from "vitest";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { configRows, readReported } from "./configRows";

const unit = (uid: string, properties: Unit["properties"]): Unit => ({
  uid,
  kind: "k",
  name: uid,
  parentId: null,
  version: "1",
  properties,
});
const camera = unit("cam", { brightness: 70, name: "x" });
const stream = unit("s", { res: "1920x1080", fps: 25 });
const cameraSchema = {
  properties: {
    brightness: { type: "integer", default: 50, "x-dev": true },
    sharpness: { type: "integer", default: 10, "x-dev": true },
    own: { type: "integer", default: 1 },
  },
};
const streamSchema = { properties: { res: { type: "string" }, fps: { type: "integer" } } };
const rows = (result: Record<string, unknown>, of = camera) =>
  configRows(of, cameraSchema, [stream], streamSchema, {}, readReported(result)).map((r) => [
    r.unit.uid,
    r.path[1],
    r.from,
    r.to,
  ]);

test("сброс: умолчания схемы и потоки из ответа; одинаковое не показываем", () => {
  expect(rows({ streams: [{ uid: "s", res: "1280x720", fps: 25 }] })).toEqual([
    ["s", "res", "1920x1080", "1280x720"],
    ["cam", "brightness", 70, 50],
  ]);
});

test("загрузка: параметры камеры только те, что она сообщила", () => {
  expect(rows({ properties: { sharpness: 20, own: 5 } })).toEqual([["cam", "sharpness", undefined, 20]]);
});

test("поля, которые сервер закрыл (Unit.writable), в план не идут", () => {
  const result = { properties: { sharpness: 20, brightness: 60 } };
  expect(rows(result, { ...camera, writable: ["brightness"] })).toEqual([["cam", "brightness", 70, 60]]);
});
