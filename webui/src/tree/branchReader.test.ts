import { QueryClient } from "@tanstack/react-query";
import { expect, test, vi } from "vitest";
import { getTreeChildren } from "../core/api/gen/contract";
import { createBranchReader } from "./branchReader";

vi.mock("../core/api/gen/contract", () => ({ getTreeChildren: vi.fn() }));

test("ветка не прочиталась, её читают снова — для дерева это всё ещё отказ, а не первое чтение", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const reader = createBranchReader(client);
  const ref = { layout: "servers", id: "d" };
  const now = () => {
    const branch = reader.get().get("servers|d");
    return [branch?.state, branch?.busy];
  };

  vi.mocked(getTreeChildren).mockRejectedValueOnce(new Error("нет ответа"));
  reader.want([ref]);
  expect(now()).toEqual(["loading", false]);
  await vi.waitFor(() => {
    expect(now()).toEqual(["failed", false]);
  });

  let answer = () => {};
  vi.mocked(getTreeChildren).mockReturnValueOnce(
    new Promise((ok) => {
      answer = () => {
        ok({ items: [] });
      };
    }),
  );
  reader.more(ref);
  await vi.waitFor(() => {
    expect(now()).toEqual(["failed", true]);
  });
  answer();
  await vi.waitFor(() => {
    expect(now()).toEqual(["ready", false]);
  });
  reader.want([]);
});
