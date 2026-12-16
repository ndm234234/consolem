import { describe, expect, it } from "vitest";
import { portAfterSsl, portOf } from "./catalogPort";

describe("порт каталога", () => {
  it("пустое поле — обычный порт: 636 с SSL, 389 без него", () => {
    expect([portOf("", true), portOf("", false)]).toEqual([636, 389]);
    expect([portOf("3269", true), portOf("70000", false), portOf("-5", true)]).toEqual([3269, 65535, 1]);
  });
  it("смена SSL переключает только обычный порт", () => {
    expect([portAfterSsl(636, false), portAfterSsl(389, true)]).toEqual([389, 636]);
    expect([portAfterSsl(3269, false), portAfterSsl(3268, true)]).toEqual([3269, 3268]);
    // 389 с SSL человек задал сам: без SSL он и так обычный
    expect([portAfterSsl(389, false), portAfterSsl(636, true)]).toEqual([389, 636]);
  });
});
