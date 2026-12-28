import { useState } from "react";
import { useT } from "../../../core/i18n/I18n";
import { useText } from "../../../core/i18n/useText";
import { eventName, eventOf } from "../catalog";
import { NO_TARGET } from "../model";
import { IconButton } from "../parts";
import { useUnits, type RuleWords } from "../words";
import { GroupedSelect } from "./GroupedSelect";
import { TargetDialog } from "./TargetDialog";

interface EndEvent {
  event: string;
  deviceId?: string;
}
const MAX = 8;
const isEvent = (v: unknown): v is EndEvent => typeof v === "object" && v !== null && "event" in v;

interface Props {
  value: unknown;
  words: RuleWords;
  /** Действие кончается только на этих событиях */
  until: boolean;
  /** Кончается звук, а не запись: на событии или раньше — по времени. Своих событий у динамика нет: объект нужен */
  sound?: "event" | "sooner" | undefined;
  onChange: (value: EndEvent[] | undefined) => void;
}
/** События, на которых действие кончается. Объект не выбран — камера шага. */
export function EndEvents({ value, words, until, sound, onChange }: Props) {
  const t = useT();
  const text = useText();
  const [picking, setPicking] = useState<number | null>(null);
  const list = Array.isArray(value) ? value.filter(isEvent) : [];
  const names = useUnits(list.flatMap((e) => e.deviceId ?? []));
  const set = (next: EndEvent[]) => onChange(next.length ? next : undefined);
  const picked = picking === null ? undefined : list[picking];
  const full = list.length >= MAX;
  // Правило помнит только код события: имена разных видов — одним пунктом
  const options = [...new Set(words.events.map((o) => o.event.id))].flatMap((event) => {
    const o = eventOf(words.events, { event });
    return o ? [{ id: event, label: eventName(o, text), group: text(o.group) }] : [];
  });
  const objectLabel = (e: EndEvent) => {
    if (e.deviceId) return names.get(e.deviceId)?.name ?? t("rules.goneShort");
    return t(needsObject(e) ? "rules.end.pick" : "rules.end.own");
  };
  const needsObject = (e: EndEvent) =>
    !e.deviceId && (!!sound || !words.eventKinds(e).some((k) => words.noun([k]) === "camera"));
  const hint = () => {
    if (sound) return t(sound === "event" ? "rules.end.hintSound" : "rules.end.hintSooner");
    return t(until ? "rules.end.hint" : "rules.end.hintOr");
  };
  return (
    <div className="rl-f rl-endev">
      <div className="rl-endh sub">{t("rules.end.title")}</div>
      {list.map((e, i) => (
        <div className="rl-end" key={i}>
          <GroupedSelect
            className="rl-end-ev"
            label={t("rules.endEventN", { n: i + 1 })}
            value={e.event}
            unknown={e.event}
            options={options}
            onChange={(event) => set(list.with(i, { event }))}
          />
          <button
            type="button"
            className={
              needsObject(e) || (e.deviceId && !names.has(e.deviceId))
                ? "btn s rl-pick rl-end-obj bad"
                : "btn s rl-pick rl-end-obj"
            }
            title={t(sound ? "rules.end.tipSound" : "rules.end.tip")}
            onClick={() => setPicking(i)}
          >
            {objectLabel(e)}
          </button>
          {e.deviceId && !sound && (
            <IconButton
              icon="rotate-ccw"
              label={t("rules.end.back")}
              onClick={() => set(list.with(i, { event: e.event }))}
            />
          )}
          <IconButton
            icon="x"
            label={t("rules.end.removeN", { n: i + 1 })}
            tip={t("rules.end.remove")}
            onClick={() => set(list.toSpliced(i, 1))}
          />
        </div>
      ))}
      <div className="rl-end-foot">
        {!full && (
          <GroupedSelect
            label={t("rules.end.add")}
            value=""
            first={`${t("rules.end.add")}…`}
            unknown=""
            options={options}
            onChange={(event) => set([...list, { event }])}
          />
        )}
        <span className="sub">
          {hint()} {full && t("rules.end.max")}
        </span>
      </div>
      {picked && picking !== null && (
        <TargetDialog
          single
          target={picked.deviceId ? { ...NO_TARGET, include: [{ uid: picked.deviceId }] } : null}
          kinds={words.eventKinds(picked)}
          words={words}
          use="then"
          fromEvent={false}
          onClose={() => setPicking(null)}
          onChange={(x) => {
            const uid = x?.include[0]?.uid;
            set(list.with(picking, { event: picked.event, ...(uid && { deviceId: uid }) }));
          }}
        />
      )}
    </div>
  );
}
