import { describe, expect, it, test } from "vitest";
import { dropHidden, extraParams } from "./stepTable";

describe("dropHidden", () => {
  it("запись на минуты — без afterSec и endEvents", () => {
    expect(dropHidden("record", { duration: "min", minutes: 10, afterSec: 0, endEvents: [] })).toEqual({
      duration: "min",
      minutes: 10,
    });
  });
  it("запись пока идёт событие — без minutes", () => {
    expect(dropHidden("record", { duration: "event", afterSec: 5, minutes: 10 })).toEqual({
      duration: "event",
      afterSec: 5,
    });
  });
  it("звук: у каждого способа закончить — свои поля, у «время или событие» — оба", () => {
    const all = { file: "a.wav", seconds: 5, endEvents: [{ event: "motion" }] };
    const kept = (until: string) => Object.keys(dropHidden("play", { ...all, until }));
    expect(kept("file")).toEqual(["file", "until"]);
    expect(kept("time")).toEqual(["file", "seconds", "until"]);
    expect(kept("endEvent")).toEqual(["file", "endEvents", "until"]);
    expect(kept("timeOrEvent")).toEqual(["file", "seconds", "endEvents", "until"]);
  });
  it("шаг без условий видимости не меняется", () => {
    expect(dropHidden("alarm", { priority: "high" })).toEqual({ priority: "high" });
  });
});

test("параметры без своих слов: заполненные, видимые и не названные рядом", () => {
  expect(extraParams("preset", { preset: 2, speed: 50, holdSec: 120 })).toEqual([
    ["speed", 50],
    ["holdSec", 120],
  ]);
  // Ноль — значение, пустое поле и выключенный флаг — нет
  expect(extraParams("preset", { preset: 2, speed: "", holdSec: 0 })).toEqual([["holdSec", 0]]);
  expect(extraParams("alarm", { priority: "normal" })).toEqual([["priority", "normal"]]);
  expect(extraParams("alarm", { priority: "high", mode: "armed", randomCamera: false })).toEqual([["mode", "armed"]]);
  // Скрытое поле не называют: форма его не показывает
  expect(extraParams("replicate", { period: "offline", minutes: 5 })).toEqual([["period", "offline"]]);
  // Действие системы: чем оно названо — не параметр
  expect(
    extraParams("ntf.email", { source: "ntf", action: "email", to: "a", subject: "b", attach: "video", videoSec: 20 }),
  ).toEqual([["videoSec", 20]]);
  // Действие, которого консоль не знает, называет всё
  expect(extraParams("ping", { count: 3 })).toEqual([["count", 3]]);
});
