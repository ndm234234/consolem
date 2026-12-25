import { expect, test } from "vitest";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { pluginHealth } from "./health";

type Condition = NonNullable<NonNullable<Unit["status"]>["conditions"]>[number];
type Ready = Omit<Condition, "type">;
const plugin = (ready: Ready | null, enabled = true, observed = {}): Pick<Unit, "properties" | "status"> => ({
  properties: { enabled },
  status: { observed, ...(ready && { conditions: [{ type: "Ready", ...ready }] }) },
});

test("состояние плагина — из условия Ready", () => {
  const state = (...of: Parameters<typeof plugin>) => pluginHealth(plugin(...of)).state;
  expect(state({ status: "true", reason: "Started" })).toBe("run");
  expect(state({ status: "false", reason: "Disabled" }, false)).toBe("off");
  expect(state({ status: "false", reason: "LicenseExceeded" })).toBe("license");
  expect(state({ status: "unknown", reason: "ServerOffline" })).toBe("nodata");
  // Причину, которой консоль не знает, она показывает словами плагина
  expect(state({ status: "false", reason: "NoCodec" })).toBe("failed");
  expect(state(null)).toBe("unsaid");
  expect(state(null, true, { licenseExceeded: true })).toBe("license");
  // Сервер без связи, а лицензии не хватило: дерево говорит о лицензии, карточка — то же
  expect(state({ status: "unknown", reason: "ServerOffline" }, true, { licenseExceeded: true })).toBe("license");
});

test("причина — без точки в конце, поле — имя свойства", () => {
  const of = {
    status: "false",
    reason: "Failed",
    message: "Порт 5060 уже занят.",
    fields: ["/properties/port"],
  } as const;
  expect(pluginHealth(plugin({ ...of, fields: [...of.fields] }))).toEqual({
    state: "failed",
    why: "Порт 5060 уже занят",
    field: "port",
  });
});
