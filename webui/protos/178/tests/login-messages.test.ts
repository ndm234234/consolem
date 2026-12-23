import fs from "node:fs";
import path from "node:path";
import { expect, test } from "vitest";

// Окно входа не ждёт словарь консоли: строки общих компонентов лежат в его коде копией (src/shell/login/shared.*.json)
const read = (file: string) =>
  JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "..", file), "utf8")) as Record<string, string>;

test.each(["ru", "en"])("строки общих компонентов в окне входа — те же, что в словаре консоли: %s", (code) => {
  const shared = read(`src/shell/login/shared.${code}.json`);
  const dict = read(`lang/${code}.json`);
  expect(shared).toEqual(Object.fromEntries(Object.keys(shared).map((key) => [key, dict[key]])));
});

test("у языков окна входа один набор строк", () => {
  for (const name of ["shell/login/shared", "core/i18n/login"])
    expect(Object.keys(read(`src/${name}.en.json`)).sort()).toEqual(Object.keys(read(`src/${name}.ru.json`)).sort());
});
