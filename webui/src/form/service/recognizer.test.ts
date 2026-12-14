import { describe, expect, it } from "vitest";
import type { FieldSchema } from "../schema";
import { problemsOf, propertiesOf, valueOf } from "./recognizer";

const schema: FieldSchema = {
  type: "object",
  properties: {
    enabled: { type: "boolean", default: false, "x-ui-order": 1 },
    address: { type: "string", default: "127.0.0.1", maxLength: 10, "x-ui-order": 2 },
    port: { type: "integer", minimum: 1, maximum: 65535, default: 10111, "x-ui-order": 3 },
    login: { type: "string", default: "", maxLength: 4, "x-ui-order": 4 },
    password: { type: "string", writeOnly: true, "x-ui-order": 5 },
    recognizerType: { type: "integer", enum: [0], default: 0, "x-ui-order": 6 },
    listMinimalScore: { type: "number", minimum: 0, maximum: 100, default: 0, "x-ui-order": 7 },
  },
};

describe("внешний распознаватель в мастере", () => {
  it("«Включён» по умолчанию — да, остальное — умолчание схемы", () => {
    expect(valueOf(schema, {}, "enabled")).toBe(true);
    expect(valueOf(schema, {}, "port")).toBe(10111);
  });
  it("все поля уходят серверу, пустой пароль — нет", () => {
    expect(propertiesOf(schema, { address: " 10.0.0.1 ", port: "10200" })).toEqual({
      enabled: true,
      address: "10.0.0.1",
      port: 10200,
      login: "",
      recognizerType: 0,
      listMinimalScore: 0,
    });
    expect(propertiesOf(schema, { password: "x", enabled: false })).toMatchObject({ password: "x", enabled: false });
  });
  it("адрес, пределы чисел и длина — до запроса", () => {
    expect(problemsOf(schema, {})).toEqual({});
    expect(problemsOf(schema, { address: " ", port: "70000", listMinimalScore: "1.5", login: "длинный" })).toEqual({
      address: { key: "svc.rec.noAddress" },
      port: { key: "svc.rec.range", params: { lo: 1, hi: 65535 } },
      login: { key: "svc.rec.tooLong", params: { n: 4 } },
    });
    expect(problemsOf(schema, { address: "a".repeat(11), port: "1.5" })).toEqual({
      address: { key: "svc.rec.addressLong", params: { n: 10 } },
      port: { key: "svc.rec.range", params: { lo: 1, hi: 65535 } },
    });
  });
});
