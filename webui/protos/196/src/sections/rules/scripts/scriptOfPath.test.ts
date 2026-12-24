import { expect, test } from "vitest";
import { scriptOfPath } from "./scriptOfPath";

test("файл из UserScripts — имя без окончания, на Linux и на Windows", () => {
  expect(scriptOfPath("/opt/AxxonSoft/AxxonOne/UserScripts/siren-test.sh")).toBe("siren-test");
  expect(scriptOfPath("C:\\Program Files\\AxxonSoft\\Axxon One\\userscripts\\Отчёт 1.0.BAT")).toBe("Отчёт 1.0");
});

test("другая папка, вложенная папка, другое окончание, нет пути — пусто", () => {
  expect(scriptOfPath("/opt/tools/siren-test.sh")).toBe("");
  expect(scriptOfPath("/opt/UserScripts/old/siren-test.sh")).toBe("");
  expect(scriptOfPath("/opt/UserScripts/siren-test.py")).toBe("");
  expect(scriptOfPath(undefined)).toBe("");
});
