import { expect, test } from "vitest";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { kindRows } from "./kindRows";
import type { DetectorRow } from "./rows";

const row = (uid: string, kind: string): DetectorRow => ({
  unit: { uid, name: uid, parentId: null, properties: { kind } } as unknown as Unit,
  owner: { uid: `cam-${uid}`, name: `Камера ${uid}` } as Unit,
  onServer: false,
  serverId: "",
});

test("фильтр списка: пустой вид — без флажка, детектор под видом — бледный, но с флажком", () => {
  const list = [row("a", "Движение"), row("b", "Движение"), row("c", "Драка")];
  const fits = ({ unit }: DetectorRow) => unit.uid === "a";
  const { rows } = kindRows(
    list,
    (r) => String(r.unit.properties["kind"]),
    "Все виды",
    new Map(),
    () => true,
    null,
    undefined,
    { fits, tip: "Фильтр списка" },
  );
  const seen = rows.flatMap((r) =>
    r.type === "node" ? [[r.node.name, r.count, r.hollow === true, r.pale === true]] : [],
  );
  expect(seen).toEqual([
    ["Все виды", 3, false, false],
    ["Движение", 2, false, false],
    ["a", undefined, false, false],
    ["b", undefined, false, true],
    ["Драка", 1, true, false],
    ["c", undefined, false, true],
  ]);
});
