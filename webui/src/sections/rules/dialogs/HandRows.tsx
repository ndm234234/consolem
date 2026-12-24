import type { RuleTrigger } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useText } from "../../../core/i18n/useText";
import { eventOf, newTrigger } from "../catalog";
import { useDevices, useDeviceWords } from "../deviceMap";
import { EventValues } from "./EventValues";
import { GroupedSelect } from "../editor/GroupedSelect";
import { triggerSample } from "../editor/unitSample";
import { useTemplates } from "../editor/useTemplates";
import type { RuleWords } from "../words";

/** Событие пробного запуска: в match — значения, а не диапазоны; device не выбрали — первое из области пункта. */
export type HandEvent = RuleTrigger & { device: string | undefined };

interface Props {
  rows: HandEvent[];
  /** События правила */
  triggers: readonly RuleTrigger[];
  any: boolean;
  words: RuleWords;
  deviceOf: (row: HandEvent) => string;
  /** Устройства событий ещё читаются */
  waits: boolean;
  onChange: (rows: HandEvent[]) => void;
}
/** Событие, заданное руками: вид и устройство. */
export function HandRows({ rows, triggers, any, words, deviceOf, waits, onChange }: Props) {
  const t = useT();
  const text = useText();
  const templates = useTemplates();
  const shown = (x: RuleTrigger) => eventOf(words.events, x);
  return rows.map((row, i) => (
    <div key={i} className="rl-row">
      <div className="rl-n">{t(i === 0 ? "rules.if" : any ? "rules.sum.or" : "rules.sum.and")}</div>
      <div className="rl-f">
        <GroupedSelect
          label={t("rules.eventN", { n: i + 1 })}
          value={shown(row)?.key ?? ""}
          unknown={words.event({ ...row, match: {} })}
          options={words.events.map((o) => ({ id: o.key, label: text(o.event.label), group: text(o.group) }))}
          onChange={(key) => {
            const o = words.events.find((x) => x.key === key);
            const own = triggers[i];
            const match = own && shown(own)?.key === key ? triggerSample(words, own, templates) : {};
            if (o) onChange(rows.with(i, { ...newTrigger(o), match, target: null, device: undefined }));
          }}
        />
      </div>
      <div className="rl-f">
        <DeviceSelect
          row={row}
          words={words}
          value={deviceOf(row)}
          waits={waits}
          onChange={(device) => onChange(rows.with(i, { ...row, device }))}
        />
      </div>
      <EventValues trigger={row} words={words} onChange={(match) => onChange(rows.with(i, { ...row, match }))} />
    </div>
  ));
}

interface DeviceProps {
  row: HandEvent;
  words: RuleWords;
  value: string;
  waits: boolean;
  onChange: (uid: string) => void;
}
function DeviceSelect(props: DeviceProps) {
  const t = useT();
  const { row, words } = props;
  const kinds = words.eventKinds(row);
  const map = useDevices(kinds);
  const { server } = useDeviceWords(map);
  const own = new Set(row.target ? words.devices(row.target, kinds).map((u) => u.uid) : []);
  const all = map?.devices ?? [];
  const inside = all.filter((u) => own.has(u.uid));
  const options = (list: typeof all) =>
    list.map((u) => (
      <option key={u.uid} value={u.uid}>
        {`${u.name} · ${server(u)}`}
      </option>
    ));
  return (
    <select aria-label={t("rules.testDevice")} value={props.value} onChange={(e) => props.onChange(e.target.value)}>
      <option value="">{props.waits ? t("common.loading") : `— ${t("rules.testDevice")} —`}</option>
      {/* Список ещё читается, а устройство правила уже известно */}
      {!map && props.value && <option value={props.value}>{words.unit(props.value)}</option>}
      {inside.length ? (
        <>
          <optgroup label={t("rules.testInside")}>{options(inside)}</optgroup>
          {inside.length < all.length && (
            <optgroup label={t("rules.testOutside")}>{options(all.filter((u) => !own.has(u.uid)))}</optgroup>
          )}
        </>
      ) : (
        options([...all])
      )}
    </select>
  );
}
