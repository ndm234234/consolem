import { expect, test } from "vitest";
import { readText } from "./readText";

const file = (...parts: (string | number[])[]) =>
  new Blob(parts.map((p) => (typeof p === "string" ? p : new Uint8Array(p))));

test("UTF-8: без метки порядка байтов, концы строк — «\\n»", async () => {
  expect(await readText(file([0xef, 0xbb, 0xbf], "# Привет\r\nimport os\rx = 1\n"), 100)).toEqual({
    text: "# Привет\nimport os\nx = 1\n",
  });
});

test("старый файл Windows: кириллица в windows-1251", async () => {
  // «Да»
  expect(await readText(file("# ", [0xc4, 0xe0]), 100)).toEqual({ text: "# Да" });
});

test("не текст и слишком длинный файл — отказ с причиной", async () => {
  expect(await readText(file("MZ", [0, 1, 2]), 100)).toEqual({ error: "binary" });
  expect(await readText(file("x".repeat(11)), 10)).toEqual({ error: "big" });
  // Такой файл консоль не читает целиком
  expect(await readText(file("x".repeat(41)), 10)).toEqual({ error: "big" });
  expect(await readText(file("ы".repeat(10)), 10)).toEqual({ text: "ы".repeat(10) });
});
