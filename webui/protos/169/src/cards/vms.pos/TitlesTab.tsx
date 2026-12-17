import type { Unit } from "../../core/api/gen/contract.schemas";
import { useSystem } from "../../core/kinds/SystemProvider";
import type { FieldSchema } from "../../form/schema";
import { Look } from "./Look";
import { Preview } from "./Preview";
import { RawLines } from "./RawLines";
import { Receipt, ShowTime } from "./Receipt";
import { usePos, useRawLines, type Pos } from "./usePos";
import { markedBounds, usePosParse } from "./usePosParse";
import { Words } from "./Words";

/** «Титры»: где и как оператор видит строки кассы. Пример — по последним строкам. */
export function TitlesTab({ unit, schema }: { unit: Unit; schema: FieldSchema }) {
  const { can } = useSystem();
  const own = usePos(unit, schema);
  const raw = useRawLines(unit);
  const parse = usePosParse(own, raw.dataUpdatedAt);
  // Титры и слова чека сервер берёт из строк после разбора
  const lines = (parse.data ?? raw.data)?.items.map((x) => x.text) ?? [];
  const pos: Pos = { ...own, rules: { ...own.rules, marked: markedBounds(parse.data) } };
  return (
    <fieldset
      className="pos-grid"
      disabled={!can("patchUnit")}
      style={{ border: 0, padding: 0, margin: 0, minInlineSize: 0 }}
    >
      <div className="pos-l">
        <Preview pos={pos} lines={lines} />
      </div>
      <div className="pos-r">
        <Look pos={pos} />
        <Receipt pos={pos} lines={lines} parsed={parse.data} />
        <ShowTime pos={pos} />
        <Words pos={pos} />
        {can("listUnitPosRaw") && <RawLines pos={pos} raw={raw} parse={parse} />}
      </div>
    </fieldset>
  );
}
