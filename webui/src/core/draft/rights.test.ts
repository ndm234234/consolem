import { QueryClient } from "@tanstack/react-query";
import { beforeEach, expect, test, vi } from "vitest";
import type { Unit, UnitDenial } from "../api/gen/contract.schemas";
import { makePlan } from "./apply";
import { drafts, editUnit, openDrafts } from "./drafts";

const server = vi.hoisted(() => ({ getUnit: vi.fn() }));
vi.mock("../api/gen/contract", async (load) => ({ ...(await load<object>()), ...server }));

const unit = (denied?: UnitDenial[]): Unit =>
  ({ uid: "c", name: "Камера", kind: "camera", properties: { fps: 25, recordMode: "off" }, denied }) as unknown as Unit;
const planned = async (fresh: Unit) => {
  editUnit(unit(), ["properties", "fps"], 10);
  editUnit(unit(), ["properties", "recordMode"], "always");
  server.getUnit.mockResolvedValue(fresh);
  return makePlan(new QueryClient(), Object.values(openDrafts(drafts.getState())), []);
};
const left = () => (drafts.getState().drafts["c"]?.edits ?? []).map((e) => e.path.join("."));
beforeEach(() => drafts.setState({ drafts: {}, accepted: {}, sending: [] }));

test("права прежние: в плане обе правки", async () => {
  const { units, denied } = await planned(unit());
  expect([units[0]?.rows.length, denied.length]).toEqual([2, 0]);
});

test("право на объект сняли: правок нет ни в плане, ни в черновике, причина названа", async () => {
  const denial: UnitDenial = { ability: "edit", feature: "DEVICES_SETUP" };
  const { units, denied } = await planned(unit([denial]));
  expect(units).toEqual([]);
  expect(denied.map((d) => d.denial)).toEqual([denial]);
  expect(left()).toEqual([]);
});

test("осталась только запись: её правка в плане, другая снята", async () => {
  const { units, denied } = await planned(
    unit([{ ability: "edit", feature: "DEVICES_SETUP", except: ["recordMode"] }]),
  );
  expect(units[0]?.rows.map((r) => r.path.join("."))).toEqual(["properties.recordMode"]);
  expect(denied.length).toBe(1);
  expect(left()).toEqual(["properties.recordMode"]);
});
