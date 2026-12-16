import { describe, expect, it } from "vitest";
import {
  changesOf,
  draftedOf,
  entryOf,
  fieldOf,
  missingOf,
  nameEngine,
  pipelineOf,
  refusalOf,
  withField,
  withVerify,
} from "./pipeline";

const t = ((key: string, values?: Record<string, unknown>) =>
  values ? `${key}(${Object.values(values).join(",")})` : key) as Parameters<typeof missingOf>[2];
const HELMET = { prompts: ["person"], attribute: { prompt: "helmet", present: false }, dwellSec: 10 };

describe("условия составного детектора", () => {
  it("умолчание не пишет, пока поля нет на сервере; сохранённое поле возвращает умолчанием явно", () => {
    expect(withField({ prompts: ["person"] }, null, "cooldownSec", 30)).toEqual({ prompts: ["person"] });
    expect(withField({ dwellSec: 10 }, { dwellSec: 10 }, "dwellSec", 0)).toEqual({ dwellSec: 0 });
    expect(withField(HELMET, HELMET, "attribute.present", true)).toMatchObject({ attribute: { present: true } });
  });

  it("снятое последнее поле убирает объект, пустой признак остаётся", () => {
    expect(withField({ prompts: ["person"] }, null, "prompts", [])).toBeUndefined();
    expect(withField({ attribute: { prompt: "helmet" } }, null, "attribute.prompt", "")).toEqual({ attribute: {} });
  });

  it("чего не хватает: без условий — ничего, с условиями — цель, слова признака, вопрос", () => {
    expect(missingOf(null, null, t)).toEqual({});
    expect(missingOf(null, HELMET, t)).toHaveProperty("prompts");
    expect(Object.keys(missingOf({ attribute: {}, verify: { enabled: true, question: " " } }, null, t))).toEqual([
      "prompts",
      "attribute.prompt",
      "verify.question",
    ]);
    expect(missingOf(HELMET, null, t)).toEqual({});
  });

  it("адрес отказа сервера — поле формы", () => {
    const at = (s: string) => fieldOf(s.split("/").slice(1));
    expect(at("/properties/pipeline/verify/lowScore")).toBe("verify.lowScore");
    expect(at("/properties/pipeline/prompts/2")).toBe("prompts");
    expect(at("/properties/pipeline/attribute")).toBe("attribute.prompt");
    expect(at("/properties/pipeline/detectBackend")).toBe("detectBackend");
    expect(at("/properties/pipeline")).toBe("prompts");
  });

  it("причины отказа — словами, незнакомая — общим текстом", () => {
    const why = (reason: string) => refusalOf({ code: "VALIDATION_FAILED", params: { reason } }, t);
    expect(why("minAboveMax")).toBe("pipe.no.minAboveMax");
    expect(why("noModel")).toBe("pipe.no.noModel");
    expect(why("unknownBackend")).toBe("pipe.no.unknownBackend");
    expect(why("shape")).toBeNull();
  });

  it("строка на каждое изменённое поле; снятые поля черновика — null", () => {
    const fields = (a: unknown, b: unknown) => changesOf(pipelineOf(a), pipelineOf(b), t).map((r) => r.label);
    expect(fields(HELMET, { ...HELMET, dwellSec: 20, verify: { enabled: true } })).toEqual([
      "pipe.f.dwellSec",
      "pipe.f.verify.enabled",
    ]);
    expect(fields(HELMET, { ...HELMET, attribute: null })).toHaveLength(3);
    expect(fields({ prompts: ["person"] }, { prompts: ["person"], dwellSec: 0 })).toEqual([]);
  });

  it("правки «Все параметры» по ключам и правка целиком складываются", () => {
    const at = (path: string, value: unknown) => ({ path: ["properties", ...path.split("/")], value });
    const unit = { name: "x", pipeline: HELMET };
    expect(draftedOf(unit, [at("pipeline/dwellSec", 20), at("name", "y")])).toEqual({ ...HELMET, dwellSec: 20 });
    expect(draftedOf(unit, [at("pipeline", { prompts: ["car"] }), at("pipeline/dwellSec", 5)])).toEqual({
      prompts: ["car"],
      dwellSec: 5,
    });
    expect(draftedOf({}, [])).toBeUndefined();
  });

  it("выключение проверки снимает границы, которые сервер отклонит, верные оставляет", () => {
    const verify = { enabled: true, question: "q" };
    expect(withVerify({ verify: { ...verify, lowScore: 90 } }, null, false)).toEqual({ verify: { question: "q" } });
    expect(withVerify({ verify: { ...verify, lowScore: 50 } }, null, false)).toEqual({
      verify: { question: "q", lowScore: 50 },
    });
  });

  it("порог входа: признака, без него — поиска", () => {
    expect(entryOf({ attribute: { threshold: 75 } }, 40)).toBe(75);
    expect(entryOf({ attribute: {} }, 40)).toBe(55);
    expect(entryOf({ prompts: ["person"] }, 40)).toBe(40);
    expect(entryOf(null, undefined)).toBe(60);
  });

  it("движок в строке изменений — подписью, а не кодом; модель VLM правка поля не трогает", () => {
    nameEngine("detectBackend", "tracker", "Нейросетевой трекер");
    expect(changesOf(HELMET, { ...HELMET, detectBackend: "tracker" }, t)).toEqual([
      { label: "pipe.f.detectBackend", from: "pipe.backend.usual", to: "Нейросетевой трекер" },
    ]);
    const own = { verify: { enabled: true, question: "q", model: "m1" } };
    expect(withField(own, own, "verify.lowScore", 50)).toMatchObject({ verify: { model: "m1", lowScore: 50 } });
  });
});
