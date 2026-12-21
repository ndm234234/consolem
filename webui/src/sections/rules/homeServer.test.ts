import { expect, test } from "vitest";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { chainOf, fitServer, homeOf, keepServer, serverIn } from "./homeServer";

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

test("сервер идёт за доменом объектов правила: домен один и другой — его первый сервер, иначе прежний", () => {
  expect(fitServer("s1", new Set(["d2"]), servers)).toBe("s2");
  expect(fitServer("s3", new Set(["d2"]), servers)).toBe("s3");
  expect(fitServer("s1", new Set(["d1", "d2"]), servers)).toBe("s1");
  expect(fitServer("s1", new Set(), servers)).toBe("s1");
  expect(fitServer("s1", new Set(["d9"]), servers)).toBeNull();
  expect(fitServer(null, new Set(["d2"]), servers)).toBeNull();
});

test("другой сервер того же домена — не правка", () => {
  expect(serverIn("d2", servers, "s3")).toBe("s3");
  expect(serverIn("d2", servers, "s1")).toBe("s2");
  expect(serverIn("d9", servers, "s1")).toBeNull();
  expect(keepServer("s2", "s3", servers)).toBe("s3");
  expect(keepServer("s2", "s1", servers)).toBe("s2");
  expect(keepServer(null, "s1", servers)).toBeNull();
  expect(keepServer("s2", null, servers)).toBe("s2");
  expect(keepServer("gone", "gone2", servers)).toBe("gone");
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
