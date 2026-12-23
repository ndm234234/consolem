import { beforeEach, expect, test, vi } from "vitest";
import type { Unit } from "../api/gen/contract.schemas";
import { ApiError } from "../api/problem";
import { presentUnits } from "./present";

const listUnits = vi.hoisted(() => vi.fn());
const getUnit = vi.hoisted(() => vi.fn());
vi.mock("../api/gen/contract", () => ({ listUnits, getUnit }));
const unit = (uid: string) => ({ uid }) as Unit;
beforeEach(() => {
  vi.resetAllMocks();
});

test("сервер ответил целиком: кого в списке нет, того нет", async () => {
  listUnits.mockResolvedValueOnce({ items: [unit("a")] }).mockResolvedValueOnce({ items: [] });
  const { units, gone } = await presentUnits(["a", "b", "c"], 2);
  expect(units.map((u) => u.uid)).toEqual(["a"]);
  expect([...gone]).toEqual(["b", "c"]);
  expect(getUnit).not.toHaveBeenCalled();
});

test("источник не ответил: об отсутствии судит только 404, о остальных консоль не говорит ничего", async () => {
  listUnits.mockResolvedValue({ items: [unit("a")], unavailable: [{ what: "domain", id: "d" }] });
  const answers: Record<string, () => Promise<Unit>> = {
    b: () => Promise.reject(new ApiError(404, null)),
    c: () => Promise.reject(new ApiError(502, null)),
    d: () => Promise.resolve(unit("d")),
  };
  getUnit.mockImplementation((id: string) => answers[id]?.());
  const { units, gone } = await presentUnits(["a", "b", "c", "d"], 200);
  expect(units.map((u) => u.uid)).toEqual(["a", "d"]);
  expect([...gone]).toEqual(["b"]);
});
