import { describe, expect, test } from "vitest";
import { GB, sizeProblem, TB } from "./size";
import {
  changeVolume,
  editNew,
  diskRoot,
  fileProblem,
  isKey,
  isLeftWhole,
  moveProblem,
  newVolume,
  isNasPath,
  partBlock,
  pickDisk,
  takenBy,
  volumeFile,
  volumeName,
  volumeProblem,
  withCrypt,
  type Disk,
  type FoundVolume,
  type TakenPlace,
  type VolumePlace,
  type VolumeProps,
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
  removable: false,
  writable: true,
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

describe("диск и файл нового тома", () => {
  const block = { ...place, object: false };
  test("съёмный диск — последний и только файлом; диск без права записи и с размером 0 консоль сама не берёт", () => {
    const usb = disk("H:", { removable: true });
    expect(
      newVolume(block, [usb, disk("I:", { writable: false }), disk("J:", { sizeBytes: 0 })], [], {}, []),
    ).toMatchObject({ disk: "H:", mode: "file" });
    expect(newVolume(block, [usb, disk("E:")], [], {}, [])).toMatchObject({ disk: "E:", mode: "part" });
    expect(newVolume(block, [disk("I:", { writable: false })], [], {}, [])).toBeNull();
  });
  test("размер неизвестен — диск открыт; закрытый диск выбрали раньше ответа — причина", () => {
    const value = newVolume(block, [disk("E:", { sizeBytes: null })], [], {}, []);
    expect(value).toEqual({ disk: "E:", mode: "part" });
    expect(volumeProblem(block, value, [disk("E:", { writable: false })])).toBe("stor.block.diskClosed");
  });
  test("имя файла: .afs добавляет консоль, чужое расширение и знаки — ошибка", () => {
    expect(volumeFile(" Склад 2 ")).toBe("Склад 2.afs");
    expect(volumeFile("a.AFS")).toBe("a.AFS");
    expect(["", ".afs", "a:b.afs", "a.mkv", "a.afs"].map(fileProblem)).toEqual([
      "empty",
      "empty",
      "chars",
      "ext",
      null,
    ]);
  });
  test("введённое имя консоль не меняет, даже занятое", () => {
    const taken: TakenPlace[] = [
      { owner: "Чужое", left: false, properties: { mode: "file", dir: "E:\\Axxon", file: "a.afs" } },
    ];
    const value = newVolume(block, [disk("E:")], [], { file: "a.afs" }, taken);
    expect(value).toMatchObject({ mode: "file", file: "a.afs" });
    expect(volumeProblem(block, { ...value, file: "a.mkv" }, [])).toBe("stor.block.file");
  });
});

describe("ключ шифрования", () => {
  const key = "0f".repeat(32);
  test("ключ — 64 знака hex", () => {
    expect([key, key.slice(1), "z".repeat(64), undefined].map(isKey)).toEqual([true, false, false, false]);
  });
  test("без ключа том не взять; хранилище без шифрования о нём не говорит", () => {
    const value = newVolume(place, [disk("E:")], [], {}, []);
    const usual = withCrypt(value, {}, true, true);
    expect(usual).toMatchObject({ encrypted: true });
    expect(volumeProblem(place, usual, [])).toBe("stor.block.key");
    expect(volumeProblem(place, withCrypt(value, { encrypted: true, encryptionKey: key }, true), [])).toBeNull();
    expect(withCrypt(value, { encrypted: false }, true, true)).not.toHaveProperty("encrypted");
    expect(withCrypt(value, { encrypted: true, encryptionKey: key }, false)).toEqual(value);
  });
});

describe("записи удалённого хранилища на диске", () => {
  const block = { ...place, object: false };
  const left = (mode: FoundVolume["mode"]): Partial<Disk> => ({
    left: [
      {
        disk: "D:",
        mode,
        sizeBytes: TB,
        storage: "block",
        recordsFrom: "2026-01-01T00:00:00Z",
        recordsTo: "2026-02-01T00:00:00Z",
        archiveName: "Архив",
        serverName: "S",
      },
    ],
  });
  test("файл с записями — раздел целиком закрыт, новый том — файлом, даже если просили раздел", () => {
    const disks = [disk("D:", left("file"))];
    expect(disks.map(partBlock)).toEqual(["left"]);
    for (const edits of [{}, { mode: "part" }]) {
      const value = newVolume(block, disks, [], edits, []);
      expect(value).toMatchObject({ disk: "D:", mode: "file", dir: "D:\\Axxon" });
      expect(volumeProblem(block, value, disks)).toBeNull();
    }
  });
  test("записи на весь диск — том не поставить и файлом", () => {
    const disks = [disk("D:", left("part")), disk("E:")];
    expect(disks.map(isLeftWhole)).toEqual([true, false]);
    for (const mode of ["part", "file"]) {
      expect(volumeProblem(block, newVolume(block, disks, [], { mode }, []), disks)).toBe("stor.block.diskLeft");
    }
    expect(volumeProblem(block, newVolume(block, disks, [], { disk: "E:" }, []), disks)).toBeNull();
  });
  test("записей нет — раздел целиком, как раньше", () => {
    expect(newVolume(block, [disk("D:", { left: [] })], [], {}, [])).toMatchObject({ mode: "part" });
  });
  test("файл выбрала консоль — на другом диске снова раздел; файл выбрал или размер ввёл человек — остаётся файл", () => {
    const [picked] = [disk("D:", left("file"))];
    const go = (edits: VolumeProps) => editNew(edits, { disk: "E:" }, { mode: "file" }, picked);
    expect(go({})).toEqual({ disk: "E:" });
    expect(go({ mode: "file" })).toEqual({ disk: "E:", mode: "file" });
    expect(go({ sizeBytes: TB })).toEqual({ disk: "E:", mode: "file", sizeBytes: TB });
    expect(editNew({}, { disk: "E:" }, { mode: "file" }, disk("D:", { others: 1 }))).toMatchObject({ mode: "file" });
  });
  test("созданный том: куда его нельзя перенести", () => {
    const was = { disk: "E:", mode: "part" };
    const to = (now: VolumeProps, at: Partial<Disk>, from: VolumeProps = was) =>
      moveProblem({ ...was, ...now }, from, disk("G:", at));
    const G = { disk: "G:" };
    // Остаётся на месте — о диске не судим
    expect(to({}, left("file"))).toBeNull();
    expect(to({ mode: "file" }, left("part"))).toBeNull();
    expect(to(G, left("file"))).toBe("stor.move.left");
    expect(to({ ...G, mode: "file" }, left("file"))).toBeNull();
    // Диск целиком отдан записям: файл тоже некуда положить
    expect(to(G, left("part"))).toBe("stor.move.leftWhole");
    expect(to({ ...G, mode: "file" }, left("part"))).toBe("stor.move.leftWhole");
    expect(to({ ...G, mode: "file" }, left("part"), { disk: "G:", mode: "file" })).toBeNull();
    expect(to({}, left("file"), { disk: "E:", mode: "file" })).toBe("stor.move.left");
    expect(to(G, { others: 1 })).toBe("stor.move.others");
    expect(to(G, { system: true })).toBe("stor.move.system");
    expect(to(G, { removable: true })).toBe("stor.move.removable");
    expect(to(G, { taken: { by: "Архив" }, others: 1 })).toBe("stor.block.diskClosed");
    expect(to(G, {})).toBeNull();
  });
  test("диск нового тома: выбранный или первый свободный несистемный; корень — по правилам ОС", () => {
    const disks = [disk("C:", { system: true }), disk("D:"), disk("E:")];
    expect([pickDisk(disks, {})?.disk, pickDisk(disks, { disk: "E:" })?.disk]).toEqual(["D:", "E:"]);
    expect([diskRoot("D:"), diskRoot("/mnt/d")]).toEqual(["D:\\", "/mnt/d"]);
  });
});
