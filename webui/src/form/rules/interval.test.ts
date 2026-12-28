import { describe, expect, it } from "vitest";
import { fitsInterval, hms, intervalSec, isAllDay, parseHms, withInterval } from "./interval";

const at = { days: [1, 2, 3, 4, 5, 6, 7], time: "00:00" };

describe("интервал правила", () => {
  it("целые минуты пишет в минутах, остальное — в секундах", () => {
    expect(withInterval(at, 300, true)).toEqual({ ...at, everyMin: 5 });
    expect(withInterval(at, 86_400, true)).toEqual({ ...at, everyMin: 1440 });
    expect(withInterval(at, 30, true)).toEqual({ ...at, everySec: 30 });
    expect(withInterval(at, 90, true)).toEqual({ ...at, everySec: 90 });
  });
  it("дольше суток — в секундах, если система их знает", () => {
    expect(withInterval(at, 172_800, true)).toEqual({ ...at, everySec: 172_800 });
    expect(withInterval(at, 172_800, false)).toEqual({ ...at, everyMin: 2880 });
  });
  it("не оставляет два интервала и хранит случайный момент", () => {
    const old = { ...at, everyMin: 5, randomShift: true };
    expect(withInterval(old, 30, true)).toEqual({ ...at, everySec: 30, randomShift: true });
    expect(withInterval(old, null, true)).toEqual(at);
  });
  it("читает интервал из обоих полей", () => {
    expect(intervalSec({ ...at, everyMin: 5 })).toBe(300);
    expect(intervalSec({ ...at, everySec: 30 })).toBe(30);
    expect(intervalSec(at)).toBeUndefined();
    expect(intervalSec(null)).toBeUndefined();
  });
  it("ноль остаётся ошибкой, а не пустым интервалом", () => {
    expect(withInterval(at, 0, true)).toEqual({ ...at, everySec: 0 });
  });
  it("предел — от секунды до 7 дней; без everySec секунд нет", () => {
    const fits = (sec: number, inSeconds: boolean) => fitsInterval(withInterval(at, sec, inSeconds), inSeconds);
    expect([1, 30, 60, 604_800].map((sec) => fits(sec, true))).toEqual([true, true, true, true]);
    expect([0, 604_801].map((sec) => fits(sec, true))).toEqual([false, false]);
    expect([0, 30, 90, 60, 172_800].map((sec) => fits(sec, false))).toEqual([false, false, false, true, true]);
    expect(fitsInterval(at, false)).toBe(true);
  });
  it("круглосуточно — все дни с полуночи", () => {
    expect(isAllDay(at)).toBe(true);
    expect(isAllDay({ ...at, time: "10:00" })).toBe(false);
    expect(isAllDay({ ...at, days: [1] })).toBe(false);
  });
});

describe("время «ЧЧ:ММ:СС»", () => {
  it("показывает и читает", () => {
    expect(hms(30)).toBe("00:00:30");
    expect(hms(604_800)).toBe("168:00:00");
    for (const sec of [1, 59, 60, 3599, 3600, 86_399, 604_800]) expect(parseHms(hms(sec))).toBe(sec);
  });
  it("понимает короткую запись", () => {
    expect(parseHms("90")).toBe(90);
    expect(parseHms("1:30")).toBe(90);
    expect(parseHms(" 1:00:05 ")).toBe(3605);
  });
  it("не время — null", () => {
    for (const bad of ["", "1:", ":30", "1:75", "1:2:3:4", "abc", "-5", "1.5"]) expect(parseHms(bad)).toBeNull();
  });
  it("в пределе от секунды до 7 дней; нет его — тоже годится", () => {
    expect([at, { ...at, everySec: 1 }, { ...at, everyMin: 10_080 }].map((x) => fitsInterval(x, true))).toEqual([
      true,
      true,
      true,
    ]);
    expect([0, 604_801, 1.5].map((everySec) => fitsInterval({ ...at, everySec }, true))).toEqual([false, false, false]);
  });
});
