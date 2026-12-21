import { expect, test } from "vitest";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { camerasOf } from "./useFolderCameras";

const cameras = (...uids: string[]) => uids.map((uid) => ({ uid }) as Unit);

test("папки читает по нескольку за раз и останавливается, когда камер хватило", async () => {
  const asked: string[] = [];
  let now = 0;
  let most = 0;
  const read = async ({ folderId = "" }: { folderId?: string }) => {
    asked.push(folderId);
    most = Math.max(most, ++now);
    await Promise.resolve();
    now--;
    // Камера лежит сразу в двух папках: считаем её один раз
    return cameras("общая", folderId);
  };
  const places = Array.from({ length: 40 }, (_, i) => ({ folderId: `f${String(i)}` }));
  const found = await camerasOf(places, 6, read);
  expect(found.map((c) => c.uid)).toEqual(["общая", "f0", "f1", "f2", "f3", "f4", "f5", "f6", "f7"]);
  expect(asked).toHaveLength(8);
  expect(most).toBe(4);
});

test("камер меньше предела — прочитаны все папки", async () => {
  const places = [{ folderId: "a" }, { folderId: "b" }];
  const found = await camerasOf(places, 500, ({ folderId = "" }) => Promise.resolve(cameras(folderId)));
  expect(found.map((c) => c.uid)).toEqual(["a", "b"]);
});
