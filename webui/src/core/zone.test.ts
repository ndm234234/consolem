import { expect, test } from "vitest";
import { inputMs, localInput, setZone, wallDate, wallMs, zoneOffset } from "./zone";

test("поле времени — по поясу системы", () => {
  setZone("Asia/Vladivostok");
  const ms = Date.UTC(2026, 11, 8, 20, 30);
  expect(localInput(ms)).toBe("2026-12-09T06:30");
  expect(inputMs("2026-12-09T06:30")).toBe(ms);
  expect(inputMs("")).toBeNaN();
  // Год ещё пишут или в нём лишние цифры
  for (const year of ["0002", "0020", "0202", "202612"]) expect(inputMs(`${year}-12-20T09:00`)).toBeNaN();
  // Перевод часов: ночь на 29 марта 2026
  setZone("Europe/Berlin");
  expect(inputMs("2026-03-29T01:30")).toBe(Date.UTC(2026, 2, 29, 0, 30));
  expect(inputMs("2026-03-29T03:30")).toBe(Date.UTC(2026, 2, 29, 1, 30));
});

test("год меньше 1000: часы системы его читают", () => {
  setZone("UTC");
  const ms = Date.parse("0202-12-20T09:00:00Z");
  expect(localInput(ms)).toBe("0202-12-20T09:00");
  expect(wallMs(new Date(202, 11, 20))).not.toBeNaN();
});

test("поля Date — часы системы", () => {
  setZone("Asia/Vladivostok");
  const ms = Date.UTC(2026, 11, 8, 20, 30);
  const d = wallDate(ms);
  expect([d.getDate(), d.getHours(), d.getMinutes()]).toEqual([9, 6, 30]);
  expect(wallMs(d)).toBe(ms);
  expect(zoneOffset(ms)).toBe(-10 * 3_600_000);
});
