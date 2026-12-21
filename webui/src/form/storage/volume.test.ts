import { describe, expect, test } from "vitest";
import { GB, sizeProblem, TB } from "./size";
import {
  changeVolume,
  editNew,
  newVolume,
  isNasPath,
  takenBy,
  volumeName,
  volumeProblem,
  type Disk,
  type TakenPlace,
  type VolumePlace,
} from "./volume";

const place: VolumePlace = {
  address: "disk",
  provider: null,
  object: true,
  serverId: "s",
  domainId: "d",
  kind: "archive.local",
  archiveId: null,
  name: "Офис",
};
const disk = (name: string, more: Partial<Disk> = {}): Disk => ({
  disk: name,
  sizeBytes: 4 * TB,
  system: false,
  free: 2 * TB,
  taken: null,
  others: 0,
  ...more,
});

describe("новый том", () => {
  test("несистемный свободный диск; объектное — папка, блочное — раздел", () => {
    const disks = [disk("C:", { system: true }), disk("D:", { taken: { by: null } }), disk("E:")];
    expect(newVolume(place, disks, [], {}, [])).toMatchObject({
      disk: "E:",
      mode: "dir",
      dir: "E:\\AxxonArchive\\Офис",
    });
    expect(newVolume({ ...place, object: false }, disks, [], {}, [])).toMatchObject({
      mode: "part",
      sizeBytes: 4 * TB,
    });
  });
  test("на диске есть другой том — файл, а не раздел", () => {
    expect(newVolume({ ...place, object: false }, [disk("E:", { others: 1 })], [], {}, [])).toMatchObject({
      mode: "file",
      file: "Офис.afs",
    });
  });
  test("все диски заняты — тома нет", () => {
    expect(newVolume(place, [disk("D:", { taken: { by: "Другое" } })], [], {}, [])).toBeNull();
  });
  test("второй том облака — тот же бакет и ключ, другая папка", () => {
    const cloud = { ...place, address: "bucket" as const, provider: "s3" };
    expect(newVolume(cloud, [], [{ bucket: "b", keyId: "k", region: "eu-west-1" }], {}, [])).toMatchObject({
      bucket: "b",
      region: "eu-west-1",
      path: "vms/vol2",
    });
  });
});

describe("чужие тома на диске", () => {
  const at = (properties: TakenPlace["properties"], left = false): TakenPlace => ({
    owner: "Первое",
    left,
    properties,
  });
  const folder = (dir: string) => at({ mode: "dir", dir });
  const file = (dir: string, name: string) => at({ mode: "file", dir, file: name });
  const block = { ...place, object: false };
  const busy = [disk("D:", { others: 1 }), disk("E:", { others: 1 })];

  test("папка по умолчанию занята — следующая по номеру", () => {
    const one = [folder("d:/AxxonArchive/офис/")];
    expect(newVolume(place, busy, [], {}, one)?.["dir"]).toBe("D:\\AxxonArchive\\Офис-2");
    const two = [...one, folder("D:\\AxxonArchive\\Офис-2")];
    expect(newVolume(place, busy, [], {}, two)?.["dir"]).toBe("D:\\AxxonArchive\\Офис-3");
  });
  test("файл по умолчанию занят — следующий по номеру в той же папке", () => {
    expect(newVolume(block, busy, [], {}, [file("D:\\Axxon", "Офис.afs")])).toMatchObject({
      dir: "D:\\Axxon",
      file: "Офис-2.afs",
    });
  });
  test("выбрали другой диск — свободное место на нём; введённая папка остаётся", () => {
    const taken = [folder("E:\\AxxonArchive\\Офис"), folder("E:\\A"), file("E:\\Rec", "Офис.afs")];
    expect(newVolume(place, busy, [], { disk: "E:" }, taken)?.["dir"]).toBe("E:\\AxxonArchive\\Офис-2");
    expect(newVolume(place, busy, [], { disk: "E:", dir: "E:\\A" }, taken)?.["dir"]).toBe("E:\\A");
    expect(newVolume(block, busy, [], { disk: "E:", dir: "E:\\Rec" }, taken)).toMatchObject({
      dir: "E:\\Rec",
      file: "Офис-2.afs",
    });
  });
  test("в папку объектного тома нельзя, рядом с файлом блочного — можно со своим файлом", () => {
    const taken = [folder("D:\\Rec"), file("D:\\Axxon", "a.afs")];
    expect(takenBy(taken, { mode: "dir", dir: "D:/rec/" })?.owner).toBe("Первое");
    expect(takenBy(taken, { mode: "file", dir: "D:\\Rec", file: "b.afs" })?.owner).toBe("Первое");
    expect(takenBy(taken, { mode: "dir", dir: "D:\\Axxon" })?.owner).toBe("Первое");
    expect(takenBy(taken, { mode: "file", dir: "D:\\Axxon", file: "A.afs" })?.owner).toBe("Первое");
    expect(takenBy(taken, { mode: "file", dir: "D:\\Axxon", file: "b.afs" })).toBeNull();
    expect(takenBy(taken, { mode: "dir", dir: "D:\\Rec2" })).toBeNull();
  });
  test("папка по умолчанию — чужого объектного тома: номер файла не поможет", () => {
    expect(newVolume(block, busy, [], {}, [folder("D:\\Axxon")])).toMatchObject({ file: "Офис.afs" });
  });
  test("на Linux регистр важен", () => {
    const taken = [folder("/mnt/Axxon")];
    expect(takenBy(taken, { mode: "dir", dir: "/mnt/axxon" })).toBeNull();
    expect(takenBy(taken, { mode: "dir", dir: "/mnt/Axxon/" })?.owner).toBe("Первое");
  });
});

test("имя тома — его место", () => {
  expect(volumeName(place, { disk: "D:", mode: "dir", dir: "D:\\A" })).toBe("D:\\A");
  expect(volumeName(place, { disk: "D:", mode: "file", dir: "D:\\A", file: "x.afs" })).toBe("D:\\A\\x.afs");
  expect(volumeName({ address: "nas", provider: null }, { disk: "\\\\nas\\v", file: "x.afs" })).toBe(
    "\\\\nas\\v\\x.afs",
  );
  expect(
    volumeName({ address: "bucket", provider: "s3c" }, { endpoint: "https://s.ru/", bucket: "b", path: "vms" }),
  ).toBe("s.ru/b/vms");
});

test("смена диска переносит папку, раздел берёт размер диска", () => {
  const disks = [disk("D:"), disk("E:", { sizeBytes: 2 * TB })];
  expect(changeVolume(place, { disk: "D:", mode: "dir", dir: "D:\\A" }, { disk: "E:" }, disks)).toEqual({
    disk: "E:",
    dir: "E:\\A",
  });
  expect(changeVolume(place, { disk: "D:", mode: "part" }, { disk: "E:" }, disks)["sizeBytes"]).toBe(2 * TB);
  const part = { disk: "E:", mode: "part", sizeBytes: 2 * TB };
  expect(changeVolume(place, part, { mode: "file" }, disks)["sizeBytes"]).toBeUndefined();
});

test("новый том: что выбрал человек и что из этого следует", () => {
  const block = { ...place, object: false };
  const disks = [disk("C:", { system: true }), disk("D:"), disk("E:", { sizeBytes: 2 * TB })];
  expect(newVolume(block, disks, [], { disk: "E:" }, [])).toEqual({ disk: "E:", mode: "part", sizeBytes: 2 * TB });
  // Раздел на системном диске не создать — файл
  expect(newVolume(block, disks, [], { disk: "C:" }, [])).toMatchObject({ mode: "file", dir: "C:\\Axxon" });
  // Из раздела в файл — 500 ГБ, как в старой
  expect(newVolume(block, disks, [], { mode: "file" }, [])).toMatchObject({ disk: "D:", sizeBytes: 500 * GB });
  expect(newVolume(place, disks, [], { sizeBytes: undefined }, [])?.["sizeBytes"]).toBeUndefined();
  // Введённая папка переходит на другой диск, предложенную консоль выберет там сама
  expect(editNew({ dir: "D:\\A" }, { disk: "E:" }, { mode: "dir" })).toEqual({ dir: "E:\\A", disk: "E:" });
  expect(editNew({}, { disk: "E:" }, { mode: "part" })).toEqual({ disk: "E:" });
  // Видел «Файл в папке» — на пустом диске тоже файл, а не раздел на весь диск
  const file = editNew({ sizeBytes: TB }, { disk: "E:" }, { mode: "file" });
  expect(newVolume(block, disks, [], file, [])).toMatchObject({ disk: "E:", mode: "file", sizeBytes: TB });
  expect(newVolume(block, disks, [], { disk: "E:", dir: "E:\\Rec" }, [])).toMatchObject({
    mode: "file",
    dir: "E:\\Rec",
  });
  expect(newVolume(block, disks, [], { mode: "part", dir: "D:\\Rec" }, [])).toMatchObject({ mode: "part" });
  // Linux: диск — папка
  expect(newVolume(place, [disk("/mnt/d/")], [], {}, [])).toMatchObject({ dir: "/mnt/d/AxxonArchive/Офис" });
});

test("что не даёт взять том", () => {
  const disks = [disk("D:", { free: 100 * GB })];
  const dir = { disk: "D:", mode: "dir", dir: "D:\\A", sizeBytes: 50 * GB };
  expect(volumeProblem(place, dir, disks)).toBeNull();
  expect(volumeProblem(place, { ...dir, dir: " " }, disks)).toBe("stor.block.dir");
  expect(volumeProblem(place, { ...dir, sizeBytes: 200 * GB }, disks)).toBe("stor.block.noRoom");
  expect(volumeProblem({ address: "nas", provider: null }, { disk: "nas", login: "u" }, [])).toBe("stor.nas.format");
  expect(volumeProblem({ address: "bucket", provider: "azure" }, {}, [])).toBe("stor.block.container");
});

test("размер тома", () => {
  expect(sizeProblem(undefined, null)).toBe("none");
  expect(sizeProblem(GB / 2, null)).toBe("small");
  expect(sizeProblem(31 * TB, null)).toBe("big");
  expect(sizeProblem(2 * TB, null)).toBeNull();
});

test("путь NAS", () => {
  expect(isNasPath("\\\\nas01\\vms")).toBe(true);
  expect(isNasPath("//nas01/vms/")).toBe(true);
  expect(isNasPath("\\\\nas01")).toBe(false);
});
