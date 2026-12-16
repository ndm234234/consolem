import { expect, it } from "vitest";
import { usesOf } from "./uses";

it("роль, чей вход ограничивает расписание, — среди тех, где оно используется", () => {
  const roles = [
    { id: "opr", name: "Оператор", scheduleId: "night" },
    { id: "grd", name: "Охрана", scheduleId: null },
    { id: "old", name: "Аудитор" },
  ];
  expect(usesOf("night", [], [], roles)).toEqual([{ type: "role", id: "opr", name: "Оператор" }]);
});
