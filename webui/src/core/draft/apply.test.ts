import { expect, test } from "vitest";
import type { OperationItem, Unit } from "../api/gen/contract.schemas";
import { editFailed, parentsFirst } from "./apply";
import type { DraftStep } from "./drafts";

const at = (uid: string, name: string, parentId: string | null = null) => ({
  unit: { uid, name, parentId } as Unit,
  rows: [],
});

test("порядок плана: по имени, дети — после родителя", () => {
  const list = [at("s", "А поток", "c"), at("x", "Б"), at("c", "Камера")];
  expect(parentsFirst(list).map((p) => p.unit.uid)).toEqual(["x", "c", "s"]);
});

test("ifEditFails: шаг прошёл, правка его объекта — нет; «принято, применится» — не отказ", async () => {
  const seen: string[][] = [];
  const step = (uid: string): DraftStep => ({
    owner: uid,
    step: 0,
    op: "rule",
    item: { uid },
    label: "",
    result: "",
    ifEditFails: (ids) => {
      seen.push([...ids]);
      return Promise.resolve();
    },
  });
  const item = (
    index: number,
    targetId: string,
    state: "ok" | "fail",
    more: Partial<OperationItem> = {},
  ): OperationItem => ({
    index,
    targetId,
    state,
    code: state === "ok" ? null : "SERVER_OFFLINE",
    ...more,
  });
  const made = { rules: [{ id: "r1", name: "", change: "created" as const }] };
  const units = [at("a", "А"), at("b", "Б"), at("c", "В")];
  await editFailed(
    units,
    [step("a"), step("b"), step("c")],
    [
      item(0, "a", "fail"),
      item(1, "b", "fail", { params: { kept: "op1" } }),
      item(2, "c", "ok"),
      item(3, "a", "ok", made),
      item(4, "b", "ok", made),
      item(5, "c", "ok", made),
    ],
  );
  expect(seen).toEqual([["r1"]]);
});
