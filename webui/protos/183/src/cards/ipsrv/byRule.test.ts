import { expect, test } from "vitest";
import { archiveEdits } from "./record";

test("регистратор: другое хранилище не включает запись камере «Только по правилу»", () => {
  expect(archiveEdits({ archiveId: "A", mode: "none" }, "B")).toEqual({ archiveId: "B" });
  expect(archiveEdits({ archiveId: "", mode: "none" }, "B")).toEqual({ archiveId: "B", recordMode: "always" });
});
