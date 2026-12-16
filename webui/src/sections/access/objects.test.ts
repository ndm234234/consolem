import { describe, expect, it } from "vitest";
import type { ReferenceAccess } from "../../core/api/gen/contract.schemas";
import { cellHistoryOf } from "./changes";
import * as edit from "./edits";
import { impactOf } from "./impact";
import { rulesOf, type Target } from "./levels";
import { bulkEdits, levelWith, micsFor, pickBulk, standing, undoOf, withCamera } from "./linked";
import type { AccessRole, AccessState } from "./model";
import { countsOf, filtered, toggled, type Facts } from "./objectFilter";
import { flat, range, treeOf } from "./objectTree";

const rules = rulesOf(
  {
    levels: {
      cam: ["FORBID", "ONLY_ARCHIVE", "MON_PROT", "MON", "ARCHIVE", "ARCH_MANAGE", "FULL"],
      tel: ["NO", "LOW", "NORMAL", "HIGH", "HIGHEST"],
      mic: ["FORBID", "MON", "FULL"],
      plug: ["NO", "FULL"],
      macro: ["FORBID", "FULL"],
    },
    defaults: ["cam", "tel", "mic", "plug", "macro"].map((key) => ({ key, levels: key })),
    folderFields: ["cam"],
    visibleFrom: { cam: "ONLY_ARCHIVE", mic: "MON" },
    joins: [],
  } as unknown as ReferenceAccess,
  new Map(),
);
const server = { id: "s1", name: "Сервер 1", offline: false };
const target = (id: string, kind: string, classes: string[], more: Partial<Target> = {}): Target => ({
  id,
  name: id,
  kind,
  classes,
  folders: [],
  domain: "dom",
  ...more,
});
const cam = target("cam1", "camera", ["cam", "tel"], { server, short: "2" });
const cam2 = target("cam2", "camera", ["cam"], { server, short: "10" });
const mic = target("mic1", "microphone", ["mic"], { server, parent: "cam1" });
const plug = target("plug:x", "plug", ["plug"]);
const byHand = target("macro:1", "macro", ["macro"], { start: "manual" });
const byEvent = target("macro:2", "macro", ["macro"], { start: "event" });
const all = [byHand, mic, cam2, plug, cam, byEvent];
const role = (objectAccess: AccessRole["objectAccess"] = {}) => edit.newRole("Роль", { id: "r", objectAccess });

describe("микрофон и телеметрия вслед за камерой", () => {
  it.each([
    ["FORBID", "FORBID", "NO"],
    ["ONLY_ARCHIVE", "FULL", "NORMAL"],
    ["MON_PROT", "MON", "NORMAL"],
    ["MON", "MON", "NORMAL"],
    ["ARCHIVE", "FULL", "NORMAL"],
    ["ARCH_MANAGE", "FULL", "NORMAL"],
    ["FULL", "FULL", "HIGHEST"],
    ["", "", ""],
  ])("камера «%s» — микрофон «%s», телеметрия «%s»", (camera, sound, ptz) => {
    expect([levelWith(rules, camera, "mic"), levelWith(rules, camera, "tel")]).toEqual([sound, ptz]);
  });
  it("незнакомый уровень камеры ничего не меняет, уровня нет в системе — тоже", () => {
    expect(levelWith(rules, "NEW", "mic")).toBeUndefined();
    const poor = { ...rules, classes: new Map([...rules.classes].filter(([c]) => c !== "mic")) };
    expect(levelWith(poor, "MON", "mic")).toBeUndefined();
  });
  it("меняется только то, что отличается, и возвращается как было", () => {
    const now = role({ cam1: { tel: "LOW" }, mic1: { mic: "MON" } });
    const made = withCamera(rules, now, cam, "MON", all);
    expect(made).toEqual([{ object: "cam1", cls: "tel", level: "NORMAL" }]);
    expect(undoOf(now, made)).toEqual([{ object: "cam1", cls: "tel", level: "LOW" }]);
    expect(standing(now, made)).toEqual([]);
    const { roles } = edit.setObjectLevels("r", made)({ roles: [now], users: [], groups: [], catalogs: [] });
    expect(standing(roles[0] ?? now, made)).toEqual(made);
  });
  it("без исключения у камеры: уходит только то, что ей соответствует", () => {
    // Запрет слушать дали отдельно: он остаётся
    const own = role({ cam1: { cam: "MON", tel: "HIGH" }, mic1: { mic: "FORBID" } });
    expect(withCamera(rules, own, cam, "", all)).toEqual([]);
    expect(micsFor(rules, own, [mic], "")).toEqual([]);
    const pair = role({ cam1: { cam: "MON", tel: "NORMAL" }, mic1: { mic: "MON" } });
    expect(withCamera(rules, pair, cam, "", all)).toEqual([
      { object: "cam1", cls: "tel", level: "" },
      { object: "mic1", cls: "mic", level: "" },
    ]);
    expect(micsFor(rules, pair, [mic], "")).toEqual([mic]);
    expect(micsFor(rules, own, [mic], "FULL")).toEqual([mic]);
  });
  it("не камера никого за собой не ведёт", () => {
    expect(withCamera(rules, role(), mic, "FULL", all)).toEqual([]);
  });
});

describe("уровень отмеченным", () => {
  it("телеметрия встаёт за камерой, её можно сменить", () => {
    const first = pickBulk(rules, {}, "cam", "FULL", ["cam", "tel"]);
    expect(first).toEqual({ cam: "FULL", tel: "HIGHEST" });
    expect(pickBulk(rules, first, "tel", "LOW", ["cam", "tel"])).toEqual({ cam: "FULL", tel: "LOW" });
    expect(pickBulk(rules, first, "cam", undefined, ["cam", "tel"])).toEqual({ tel: "HIGHEST" });
  });
  it("каждому объекту — только его классы; микрофон камеры — по уровню камеры", () => {
    expect(bulkEdits(rules, [cam, cam2], { cam: "MON", tel: "HIGH" }, [mic])).toEqual([
      { object: "cam1", cls: "cam", level: "MON" },
      { object: "cam1", cls: "tel", level: "HIGH" },
      { object: "cam2", cls: "cam", level: "MON" },
      { object: "mic1", cls: "mic", level: "MON" },
    ]);
  });
  it("микрофон с уровнем из панели второй раз не меняется", () => {
    expect(bulkEdits(rules, [cam2, mic], { cam: "FORBID", mic: "FULL" }, [mic])).toEqual([
      { object: "cam2", cls: "cam", level: "FORBID" },
      { object: "mic1", cls: "mic", level: "FULL" },
    ]);
  });
  it("история ячеек называет каждый объект", () => {
    const from: AccessState = { roles: [role({ mic1: { mic: "MON" } })], users: [], groups: [], catalogs: [] };
    const to = edit.setObjectLevels("r", [
      { object: "mic1", cls: "mic", level: "" },
      { object: "cam2", cls: "cam", level: "FULL" },
    ])(from);
    expect(cellHistoryOf(from, to)).toHaveLength(2);
    expect(cellHistoryOf(from, to)).toEqual(
      expect.arrayContaining([
        { roleId: "r", key: "mic1", field: "mic", from: "MON", to: null },
        { roleId: "r", key: "cam2", field: "cam", from: null, to: "FULL" },
      ]),
    );
  });
  it("«Без исключения» убирает строку объекта целиком", () => {
    const from: AccessState = { roles: [role({ cam2: { cam: "MON" } })], users: [], groups: [], catalogs: [] };
    const to = edit.setObjectLevels("r", [{ object: "cam2", cls: "cam", level: "" }])(from);
    expect(to.roles[0]?.objectAccess).toEqual({});
    expect(from.roles[0]?.objectAccess).toEqual({ cam2: { cam: "MON" } });
  });
});

describe("дерево объектов", () => {
  const tree = (...found: Target[]) => treeOf(rules, all, new Set(found.map((x) => x.id)));
  it("сервер → камера → микрофон, затем плагины и правила по запуску", () => {
    const groups = tree(...all);
    expect(flat(groups).map((g) => g.id)).toEqual(["srv:s1", "plug", "macro", "start:event", "start:manual"]);
    expect(groups[0]?.rows.map((r) => [r.target.id, r.depth])).toEqual([
      ["cam1", 0],
      ["mic1", 1],
      ["cam2", 0],
    ]);
  });
  it("найден только микрофон: камера стоит над ним и в счёт не идёт", () => {
    const [group] = tree(mic);
    expect(group?.rows.map((r) => [r.target.id, r.context])).toEqual([
      ["cam1", true],
      ["mic1", false],
    ]);
    expect(group?.found).toEqual([mic]);
  });
  it("камеры нет в перечне: микрофон стоит сам", () => {
    expect(treeOf(rules, [mic], new Set(["mic1"]))[0]?.rows).toEqual([{ target: mic, depth: 0, context: false }]);
  });
  it("Shift отмечает от прошлой строки в обе стороны", () => {
    const order = ["a", "b", "c", "d"];
    expect(range(order, "b", "d")).toEqual(["b", "c", "d"]);
    expect(range(order, "d", "b")).toEqual(["b", "c", "d"]);
    expect(range(order, null, "c")).toEqual(["c"]);
    expect(range(order, "скрыта", "c")).toEqual(["c"]);
  });
});

describe("отбор объектов", () => {
  const facts = new Map<string, Facts>([
    ["cam1", { type: "Камера", level: "Полный" }],
    ["cam2", { type: "Камера", level: "Нет" }],
    ["mic1", { type: "Микрофон", level: "Нет" }],
  ]);
  const list = [cam, cam2, mic];
  it("внутри признака — любое из значений, между признаками — все", () => {
    const filter = toggled(toggled({}, "type", "Камера"), "level", "Нет");
    expect(filtered(list, facts, filter)).toEqual([cam2]);
    expect(filtered(list, facts, toggled(filter, "level", "Полный"))).toEqual([cam, cam2]);
    expect(filtered(list, facts, toggled(filter, "type", "Камера"))).toEqual([cam2, mic]);
  });
  it("счёт значения — при остальном отборе; отмеченное видно и с нулём", () => {
    const filter = { type: ["Микрофон"], level: ["Полный"] };
    expect(countsOf(list, facts, filter, "level")).toEqual([
      { value: "Нет", n: 1 },
      { value: "Полный", n: 0 },
    ]);
  });
});

describe("последствия: уровень вырос и снизился", () => {
  const ivan = edit.newUser("ivan", { id: "ivan", roleIds: ["r"], lastLoginDate: "2026-06-15" });
  const world = { rules, folders: new Map(), today: "2026-06-15" };
  const start: AccessState = {
    roles: [
      edit.newRole("Роль", {
        id: "r",
        global: { ...edit.emptyRights(), feat: ["WEB_UI_LOGIN"] },
        kindAccess: { cam: "MON", tel: "LOW" },
      }),
    ],
    users: [ivan],
    groups: [],
    catalogs: [],
  };
  const impact = (...list: [string, string, string][]) =>
    impactOf(
      world,
      start,
      edit.setObjectLevels(
        "r",
        list.map(([object, cls, level]) => ({ object, cls, level })),
      )(start),
      [cam, cam2],
    );
  it("видимый объект сменил уровень, в том числе у телеметрии", () => {
    expect(impact(["cam1", "tel", "HIGH"], ["cam2", "cam", "ONLY_ARCHIVE"])).toMatchObject([
      { lose: 0, gain: 0, up: 1, down: 1 },
    ]);
  });
  it("объект пропал — это потеря, а не снижение", () => {
    expect(impact(["cam2", "cam", "FORBID"])).toMatchObject([{ lose: 1, up: 0, down: 0 }]);
  });
  it("уровень тот же — последствий нет", () => {
    expect(impact(["cam2", "cam", "MON"])).toEqual([]);
  });
});
