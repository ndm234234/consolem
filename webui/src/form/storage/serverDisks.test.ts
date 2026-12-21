import { expect, test } from "vitest";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { diskVolumes, disksOf, segments, serverDisks, type DiskInfo, type DiskVolume } from "./serverDisks";

const GB = 1024 ** 3;
const disk = (name: string, sizeGb: number | null, freeGb: number | null, more: Partial<DiskInfo> = {}): DiskInfo => ({
  disk: name,
  sizeBytes: sizeGb === null ? null : sizeGb * GB,
  freeBytes: freeGb === null ? null : freeGb * GB,
  system: false,
  removable: false,
  ...more,
});
const vol = (archiveId: string, at: string, gb: number): DiskVolume => ({ archiveId, disk: at, bytes: gb * GB });

test("диски из ответа сервера: чего нет, то null", () => {
  expect(
    disksOf([
      { disk: "C:", sizeBytes: 100, system: true, freeBytes: 40 },
      { disk: "H:", sizeBytes: 50, removable: true },
      { disk: "X:" },
      { sizeBytes: 5 },
      "мусор",
      { disk: "Y:", sizeBytes: -1, freeBytes: "много" },
    ]),
  ).toEqual([
    { disk: "C:", sizeBytes: 100, system: true, removable: false, freeBytes: 40 },
    { disk: "H:", sizeBytes: 50, system: false, removable: true, freeBytes: null },
    { disk: "X:", sizeBytes: null, system: false, removable: false, freeBytes: null },
    { disk: "Y:", sizeBytes: null, system: false, removable: false, freeBytes: null },
  ]);
  expect(disksOf(undefined)).toEqual([]);
});

test("другое — объём минус тома минус свободно, не меньше нуля", () => {
  const { rows } = serverDisks(
    [disk("D:", 100, 30), disk("E:", 100, 10), disk("F:", 100, 70)],
    [vol("A", "D:", 50), vol("A", "E:", 95), vol("B", "D:", 10)],
    ["A", "B"],
  );
  expect(rows.map((r) => (r.otherBytes ?? -1) / GB)).toEqual([10, 0, 30]);
  expect(rows[0]?.shares).toEqual([
    { archiveId: "A", bytes: 50 * GB },
    { archiveId: "B", bytes: 10 * GB },
  ]);
});

test("итог: всего, хранилища, свободно; доли хранилищ складываются по дискам", () => {
  const { total } = serverDisks(
    [disk("C:", 100, 60, { system: true }), disk("D:", 200, 100), disk("E:", 200, 150)],
    [vol("A", "D:", 80), vol("A", "E:", 20), vol("B", "E:", 10)],
    ["A", "B"],
  );
  expect(total.sizeBytes).toBe(500 * GB);
  expect(total.storageBytes).toBe(110 * GB);
  expect(total.freeBytes).toBe(310 * GB);
  expect(total.shares).toEqual([
    { archiveId: "A", bytes: 100 * GB },
    { archiveId: "B", bytes: 10 * GB },
  ]);
  expect(total.otherBytes).toBe(80 * GB);
  // Полоса: хранилища, другое, свободно — в этом порядке
  expect(total.bar?.map((s) => s.part.kind)).toEqual(["archive", "archive", "other", "free"]);
});

test("нет свободного места в данных сервера — чисел не придумываем", () => {
  const { rows, total } = serverDisks([disk("D:", 100, null), disk("E:", 100, 20)], [vol("A", "D:", 40)], ["A"]);
  expect(rows[0]?.freeBytes).toBeNull();
  expect(rows[0]?.otherBytes).toBeNull();
  expect(rows[0]?.bar?.map((s) => s.part.kind)).toEqual(["archive"]);
  // Один диск молчит — в итоге нет ни «других файлов», ни полосы: часть дисков выдала бы себя за все
  expect(total).toMatchObject({ freeBytes: null, otherBytes: null, bar: null, sizeBytes: 200 * GB });
});

test("нет объёма — диск без полосы, а итог объёма неизвестен", () => {
  const { rows, total } = serverDisks([disk("D:", null, 5), disk("E:", 100, 20)], [vol("A", "D:", 10)], ["A"]);
  expect(rows[0]?.bar).toBeNull();
  expect(rows[0]?.otherBytes).toBeNull();
  expect(total).toMatchObject({ sizeBytes: null, otherBytes: null, bar: null, storageBytes: 10 * GB });
});

test("тома больше диска: полоса не вылезает за край", () => {
  const parts = segments(100, [
    { part: { kind: "archive", archiveId: "A" }, bytes: 120 },
    { part: { kind: "free" }, bytes: 30 },
  ]);
  expect(parts.reduce((sum, p) => sum + p.percent, 0)).toBeCloseTo(100);
  expect(segments(0, [{ part: { kind: "free" }, bytes: 5 }])).toEqual([]);
});

const unit = (uid: string, kind: string, parentId: string | null, properties: Record<string, unknown>): Unit => ({
  uid,
  kind,
  name: uid,
  parentId,
  version: "1",
  properties,
});

test("диском сервера считаются только тома хранилищ на диске: NAS и облако — нет, выключенный том — да", () => {
  const archives = [
    unit("A", "archive.local", "S", {}),
    unit("N", "archive.network", "S", {}),
    unit("C", "archive.cloud", null, {}),
  ];
  const volumes = [
    unit("v1", "volume", "A", { disk: "D:", sizeBytes: 10 }),
    unit("v2", "volume", "A", { disk: "E:", sizeBytes: 5, enabled: false }),
    // NAS: путь есть, диска сервера нет
    unit("v3", "volume", "N", { dir: "\\\\nas\\video", sizeBytes: 99 }),
    // У NAS случайно есть свойство disk — всё равно не диск сервера
    unit("v4", "volume", "N", { disk: "Z:", sizeBytes: 99 }),
    unit("v5", "volume", "C", { sizeBytes: 99 }),
    // Хранилище другого сервера в список не передали
    unit("v6", "volume", "B", { disk: "D:", sizeBytes: 77 }),
  ];
  expect(diskVolumes(archives, volumes, (kind) => kind === "archive.local")).toEqual([
    { archiveId: "A", disk: "D:", bytes: 10 },
    { archiveId: "A", disk: "E:", bytes: 5 },
  ]);
});
