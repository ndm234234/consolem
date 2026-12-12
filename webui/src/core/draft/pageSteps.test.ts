import { describe, expect, it } from "vitest";
import { pageSteps, type DraftStep } from "./drafts";

const step = (owner: string, label: string, page?: string): DraftStep => ({
  owner,
  step: 0,
  op: "x",
  item: { uid: owner },
  label,
  result: "",
  ...(page && { page }),
});

describe("pageSteps", () => {
  it("шаги объекта страницы, затем заведённые на ней у других", () => {
    const own = step("store", "своё");
    const rule = step("cam", "правило", "store");
    const elsewhere = step("cam", "с карточки камеры");
    const all = { cam: [elsewhere, rule], store: [own] };
    expect(pageSteps(all, "store")).toEqual([own, rule]);
    expect(pageSteps(all, "cam")).toEqual([elsewhere, rule]);
    expect(pageSteps(all, "none")).toEqual([]);
  });
});
