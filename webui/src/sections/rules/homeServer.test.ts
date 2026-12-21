import { expect, test } from "vitest";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { chainOf, homeOf } from "./homeServer";

const servers = [
  { uid: "s1", domainId: "d1" },
  { uid: "s2", domainId: "d2" },
  { uid: "s3", domainId: "d2" },
];
const unit = (uid: string, properties: Unit["properties"] = {}, observed = {}) =>
  ({ uid, domainId: "d2", properties, status: { observed } }) as unknown as Unit;

test("сервер нового правила: сам сервер, serverId объекта или предка", () => {
  expect(homeOf([unit("s3")], servers)).toBe("s3");
  expect(homeOf([unit("cam", { serverId: "s3" })], servers)).toBe("s3");
  expect(homeOf([unit("cam", {}, { serverId: "s3" })], servers)).toBe("s3");
  expect(homeOf([unit("det"), unit("cam", { serverId: "s3" })], servers)).toBe("s3");
});
test("сервера у объекта нет или правилу он не годится — первый сервер его домена; объекта нет — первый", () => {
  expect(homeOf([unit("cam")], servers)).toBe("s2");
  expect(homeOf([unit("cam", { serverId: "free" })], servers)).toBe("s2");
  expect(homeOf([{ ...unit("d2"), domainId: null }], servers)).toBe("s2");
  expect(homeOf([], servers)).toBe("s1");
  expect(homeOf([], [])).toBeNull();
});

test("цепочка объекта: детектор, камера, регистратор; предка не прочитать — ошибка, а не короткая цепочка", async () => {
  const parents: Record<string, string | null> = { det: "cam", cam: "nvr", nvr: null, lost: "gone" };
  const read = (uid: string) =>
    uid in parents
      ? Promise.resolve({ ...unit(uid), parentId: parents[uid] ?? null })
      : Promise.reject(new Error("нет связи"));
  expect((await chainOf(read, "det")).map((u) => u.uid)).toEqual(["det", "cam", "nvr"]);
  expect((await chainOf(read, "nvr,det")).map((u) => u.uid)).toEqual(["nvr"]);
  await expect(chainOf(read, "lost")).rejects.toThrow("нет связи");
});
