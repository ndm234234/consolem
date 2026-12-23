import { expect, test } from "vitest";
import { serverQueries } from "./serverQueries";

test("фраза и её слова, самое точное первым", () => {
  expect(serverQueries("Камера 209221")[0]).toEqual({ phrase: "камера 209221", words: ["209221", "камера"] });
  expect(serverQueries("Склад камера")[0]).toEqual({ phrase: "склад камера", words: ["камера", "склад"] });
  expect(serverQueries(" ")).toEqual([]);
});

test("другой раскладки в английской версии нет", () => {
  expect(serverQueries("rfvthf").map((x) => x.phrase)).toEqual(["rfvthf"]);
});
