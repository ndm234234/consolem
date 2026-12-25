import { Held } from "../../ui/Held";
import { useId, useState } from "react";
import { useIntl } from "react-intl";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { shown, valueAt, type Path } from "../../core/draft/draft";
import { editUnit, useDrafts } from "../../core/draft/drafts";
import { useT } from "../../core/i18n/I18n";
import { useText } from "../../core/i18n/useText";
import { isWritable } from "../../core/kinds/abilities";
import { useKeptQuery } from "../../core/kept";
import { EditSections, type EditSection } from "../../form/EditSections";
import { Switch } from "../../form/Field";
import { pathsOf } from "../../form/FieldList";
import { entries, type FieldSchema } from "../../form/schema";
import { unitLabel } from "../../form/useValueText";
import { Labelled } from "../../ui/Labelled";
import { matches } from "../../ui/pages";
import { SearchBox } from "../../ui/SearchBox";
import { channelNo, type TabProps } from "./parts";
import { asRanges, DIMENSIONS, rangeError, withRange, type Dimension, type Range, type Typed } from "./ranges";

export const BOARD_TAB = "tab.ipsrv.io";
const RANGES = "channelRanges";
const PATH = ["properties", RANGES];

/** «Плата ввода-вывода»: опрос и допуски каналов. */
export function BoardTab({ unit, schema, parts }: TabProps) {
  const t = useT();
  const [query, setQuery] = useKeptQuery("ipsrg");
  // Пары с ошибкой: в черновик они не идут, но и пропасть не должны
  const [bad, setBad] = useState<Readonly<Record<string, Typed | undefined>>>({});
  const fields = entries(schema).filter(([, p]) => p["x-ui-tab"]?.key === BOARD_TAB);
  const ranges = fields.find(([name]) => name === RANGES)?.[1];
  const plain = fields.filter(([name]) => name !== RANGES);
  const rows = parts.channels.filter((c) => matches(query, c.name, channelNo(c)));
  const items: EditSection[] = [];
  if (plain.length)
    items.push({
      id: "poll",
      title: t("ips.poll"),
      edits: pathsOf(plain),
      body: (editing) => (
        <div className={editing ? undefined : "cs-ro"}>
          {plain.map(([name, p]) =>
            p.type === "boolean" ? (
              <ReportSwitch
                key={name}
                unit={unit}
                path={["properties", name]}
                schema={p}
                locked={!editing || !isWritable(unit, name)}
              />
            ) : (
              <div className="g g-form" key={name}>
                <Poll unit={unit} path={["properties", name]} schema={p} locked={!editing || !isWritable(unit, name)} />
              </div>
            ),
          )}
        </div>
      ),
    });
  if (ranges)
    items.push({
      id: "ranges",
      title: t("ips.ranges"),
      mark: <span className="sub">{parts.channels.length}</span>,
      edits: [PATH],
      onUndo: () => setBad({}),
      body: (editing) => (
        <div className={editing ? undefined : "cs-ro"}>
          {Object.values(bad).some(Boolean) && <Held />}
          <div className="ips-bar">
            <SearchBox placeholder={t("ips.findChannel")} value={query} onChange={setQuery} />
          </div>
          <div className="ips-ch-wrap">
            <table className="lan-tbl ips-ch ips-rgt">
              <colgroup>
                <col style={{ width: 72 }} />
                <col />
                <col style={{ width: 200 }} />
                <col style={{ width: 200 }} />
              </colgroup>
              <thead>
                <tr>
                  <th className="ips-no">{t("ips.col.channel")}</th>
                  <th>{t("ips.col.name")}</th>
                  {DIMENSIONS.map((d) => (
                    <th key={d}>{t(`ips.${d}`)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.uid}>
                    <td className="ips-no">{channelNo(c)}</td>
                    <td className="ips-nm">{c.name}</td>
                    {DIMENSIONS.map((d) => (
                      <RangeCell
                        key={d}
                        unit={unit}
                        channel={c}
                        dimension={d}
                        limits={limitsOf(ranges, d)}
                        locked={!editing}
                        bad={bad[`${c.uid} ${d}`]}
                        onBad={(pair) => setBad({ ...bad, [`${c.uid} ${d}`]: pair })}
                      />
                    ))}
                  </tr>
                ))}
                {!rows.length && (
                  <tr>
                    <td className="empty" colSpan={4}>
                      {t(parts.channels.length ? "common.nothing" : "ips.noChannels")}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="ips-foot">
            {`${t("ips.shown", { n: rows.length, total: parts.channels.length })} ${t("ips.rangesNote")}`}
          </div>
        </div>
      ),
    });
  return <EditSections unit={unit} page="ipsrv.iob" items={items} />;
}

interface FieldProps {
  unit: Unit;
  path: Path;
  schema: FieldSchema;
  locked: boolean;
}
/** Период опроса: пустой — как у драйвера. */
function Poll({ unit, path, schema, locked }: FieldProps) {
  const t = useT();
  const text = useText();
  const { messages } = useIntl();
  const value = useDrafts((s) => shown(unit, s.drafts[unit.uid], path)) ?? schema.default;
  const { minimum = 0, maximum = Infinity, "x-ui-unit": unitName } = schema;
  const bad = typeof value === "number" && (value < minimum || value > maximum);
  return (
    <Labelled label={text(schema["x-label"])}>
      {(id) => (
        <>
          <div className="gb-in">
            <input
              id={id}
              type="number"
              min={minimum}
              max={maximum}
              className={bad ? "dev-bad" : undefined}
              aria-invalid={bad}
              placeholder={t("ips.pollDriver")}
              disabled={locked}
              value={typeof value === "number" ? value : ""}
              onChange={(e) => editUnit(unit, path, e.target.value === "" ? undefined : Number(e.target.value))}
            />
            <span>{unitName && unitLabel(messages, unitName)}</span>
          </div>
          <p className={bad ? "sub dev-addr-warn" : "sub"} aria-live="polite">
            {bad ? t("ips.range.err.limits", { min: minimum, max: maximum }) : t("ips.pollNote")}
          </p>
        </>
      )}
    </Labelled>
  );
}

function ReportSwitch({ unit, path, schema, locked }: FieldProps) {
  const t = useT();
  const text = useText();
  const id = useId();
  const on = (useDrafts((s) => shown(unit, s.drafts[unit.uid], path)) ?? schema.default) === true;
  return (
    <div className="dev-model-sw">
      <span className="cs-send">
        <Switch on={on} labelId={id} disabled={locked} onChange={() => editUnit(unit, path, !on)} />
        <span className="cs-send-t" id={id}>
          {text(schema["x-label"])}
        </span>
      </span>
      <p className="sub" aria-live="polite">
        {t(on ? "ips.reportOn" : "ips.reportOff")}
      </p>
    </div>
  );
}

function limitsOf(ranges: FieldSchema, dimension: Dimension): Range {
  const { min, max } = ranges.items?.properties?.[dimension]?.properties ?? {};
  return { min: min?.minimum ?? -Infinity, max: max?.maximum ?? Infinity };
}

interface CellProps {
  unit: Unit;
  channel: Unit;
  dimension: Dimension;
  limits: Range;
  locked: boolean;
  /** Набрано с ошибкой */
  bad: Typed | undefined;
  onBad: (pair: Typed | undefined) => void;
}
/** «От» и «до» канала. Пара с ошибкой в черновик не идёт. */
function RangeCell({ unit, channel, dimension, limits, locked, bad, onBad }: CellProps) {
  const t = useT();
  const list = asRanges(useDrafts((s) => shown(unit, s.drafts[unit.uid], PATH)));
  const no = Number(channelNo(channel));
  const saved = list.find((x) => x.channel === no)?.[dimension];
  const typedOf = (r: Range | undefined): Typed => ({ min: String(r?.min ?? ""), max: String(r?.max ?? "") });
  const onServer = typedOf(asRanges(valueAt(unit, PATH)).find((x) => x.channel === no)?.[dimension]);
  const typed = bad ?? typedOf(saved);
  const error = rangeError(typed, limits);
  const change = (next: Typed) => {
    const wrong = rangeError(next, limits) !== null;
    onBad(wrong ? next : undefined);
    // С ошибкой — допуск с сервера: начало набора уже в плане, уйти оно не должно
    editUnit(unit, PATH, withRange(list, no, dimension, wrong ? onServer : next));
  };
  const input = (side: keyof Range) => (
    <input
      type="number"
      step="any"
      className={error ? "dev-bad" : undefined}
      aria-invalid={error !== null}
      aria-label={t(`ips.range.${side}`, { what: t(`ips.${dimension}`), name: channel.name })}
      disabled={locked}
      value={typed[side]}
      onChange={(e) => change({ ...typed, [side]: e.target.value })}
    />
  );
  return (
    <td>
      <div className="ips-rg">
        {input("min")}
        <span aria-hidden>—</span>
        {input("max")}
      </div>
      <p className="sub ips-rg-err" aria-live="polite">
        {error && t(`ips.range.err.${error}`, { ...limits })}
      </p>
    </td>
  );
}
