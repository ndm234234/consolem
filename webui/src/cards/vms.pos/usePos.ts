import { useQuery } from "@tanstack/react-query";
import { listUnitPosRaw } from "../../core/api/gen/contract";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { shown } from "../../core/draft/draft";
import { editUnit, useDrafts } from "../../core/draft/drafts";
import { canEditField } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import type { FieldSchema } from "../../form/schema";
import { asOverlays } from "./area";
import { asStrings, asWords, type ReceiptRules } from "./receiptText";

/** Настройки кассы: черновик поверх сервера, нет значения — умолчание схемы. */
export function usePos(unit: Unit, schema: FieldSchema) {
  const system = useSystem();
  const draft = useDrafts((s) => s.drafts[unit.uid]);
  const own = (name: string) => shown(unit, draft, ["properties", name]);
  const value = (name: string) => own(name) ?? schema.properties?.[name]?.default;
  const set = (name: string, next: unknown) => {
    // Пустой список там, где его не было, — не правка
    const empty = Array.isArray(next) && !next.length && unit.properties[name] === undefined;
    editUnit(unit, ["properties", name], empty ? undefined : next);
  };
  const rules: ReceiptRules = {
    start: asStrings(value("receiptStartWords")),
    end: asStrings(value("receiptEndWords")),
    byStart: value("receiptSplit") === "none",
    ignoreCase: value("ignoreCase") !== false,
    billsOnly: value("billsOnly") === true,
    eraseOnEnd: value("eraseOnEnd") === true,
  };
  const font = value("overlayFont");
  const height = own("overlayFontHeight");
  return {
    unit,
    schema,
    own,
    value,
    set,
    /** Поле можно менять */
    open: (name: string) => canEditField(system, unit, name),
    rules,
    font: typeof font === "string" ? font : "",
    words: asWords(value("words")),
    overlays: asOverlays(value("overlays")),
    /** Высота строки — доля высоты кадра; не задана — по размеру в пунктах */
    lineHeight: typeof height === "number" ? height : (Number(value("overlayFontSize") ?? 12) * 1.667) / 360,
  };
}
export type Pos = ReturnType<typeof usePos>;

/** Последние строки от кассы. */
export function useRawLines(unit: Unit) {
  const { can } = useSystem();
  return useQuery({
    queryKey: ["unit", unit.uid, "posRaw"],
    enabled: can("listUnitPosRaw"),
    queryFn: () => listUnitPosRaw(unit.uid, { limit: 50 }),
  });
}
