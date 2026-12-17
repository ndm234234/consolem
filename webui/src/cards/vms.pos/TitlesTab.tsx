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
  const parse = usePosParse(own, { rawAt: raw.dataUpdatedAt });
  // Титры и слова чека сервер берёт из строк после разбора
  const lines = (parse.data ?? raw.data)?.items.map((x) => x.text) ?? [];
  const pos: Pos = { ...own, rules: { ...own.rules, marked: markedBounds(parse.data) } };
  // Читатель поля не меняет, но строки кассы смотрит и так, и так
  const locked = { disabled: !can("patchUnit"), style: { display: "contents" } };
  return (
    <div className="pos-grid">
      <div className="pos-l">
        <fieldset {...locked}>
          <Preview pos={pos} lines={lines} />
        </fieldset>
      </div>
      <div className="pos-r">
        <fieldset {...locked}>
          <Look pos={pos} />
          <Receipt pos={pos} lines={lines} parsed={parse.data} />
          <ShowTime pos={pos} />
          <Words pos={pos} />
        </fieldset>
        {can("listUnitPosRaw") && <RawLines pos={pos} raw={raw} parse={parse} />}
      </div>
    </div>
  );
}
