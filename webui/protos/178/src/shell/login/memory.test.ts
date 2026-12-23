import { describe, expect, it } from "vitest";
import { changeAddress, type Domain } from "./memory";

const hq: Domain = { id: "10.0.11.30", address: "10.0.11.30", name: "Центральный офис" };
const kzn: Domain = { id: "kzn.vms.local", address: "KZN.vms.local", name: "Филиал Казань" };
const form = { domains: [hq, kzn], picked: new Set([kzn.id]) };

describe("changeAddress", () => {
  it("новый адрес — другой сервер: место и галочка прежние, имени нет", () => {
    expect(changeAddress(form, kzn.id, " KZN2.vms.local ")).toEqual({
      domains: [hq, { id: "kzn2.vms.local", address: "KZN2.vms.local" }],
      picked: new Set(["kzn2.vms.local"]),
    });
  });
  it("домен без галочки остаётся без неё", () => {
    expect(changeAddress(form, hq.id, "10.0.11.31")).toMatchObject({ picked: new Set([kzn.id]) });
  });
  it("адреса нет, адрес другого домена, адрес прежний", () => {
    expect(changeAddress(form, hq.id, "  ")).toBe("empty");
    expect(changeAddress(form, hq.id, "kzn.VMS.local")).toBe("dup");
    expect(changeAddress(form, kzn.id, "kzn.vms.local")).toBeNull();
  });
});
