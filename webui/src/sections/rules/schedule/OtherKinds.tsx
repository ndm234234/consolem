import { useId } from "react";
import { useIntl } from "react-intl";
import { useT } from "../../../core/i18n/I18n";
import { wallMs } from "../../../core/zone";
import { Button } from "../../../ui/Button";
import { DateInput } from "../../../ui/DateInput";
import { Icon } from "../../../ui/Icon";
import { NumberInput } from "../parts";
import { Blocks, IntervalRows, Ruler } from "./IntervalRows";
import {
  addDays,
  byDate,
  carryOf,
  cycleDay,
  dateOf,
  DAY_MIN,
  hm,
  iso,
  minuteOf,
  ownDay,
  resizeCycle,
  sun,
  type Sun,
} from "./math";
import { useScheduleText } from "./useScheduleText";
import type { EditorProps } from "./edit";

const CYCLE_MAX = 31;

/** Цикл смен: «сутки через трое». */
export function CycleEditor({ schedule, now, onChange }: EditorProps) {
  const t = useT();
  const id = useId();
  const { cycle } = schedule;
  const today = cycleDay(cycle, now);
  const set = (next: typeof cycle) => onChange?.({ ...schedule, cycle: next });
  return (
    <>
      <fieldset disabled={!onChange} style={{ display: "contents" }}>
        <div className="g sch-g3">
          <div>
            <label>{t("rules.sch.cycleLength")}</label>
            <NumberInput
              label={t("rules.sch.cycleLength")}
              min={1}
              max={CYCLE_MAX}
              clamp
              value={cycle.length}
              onChange={(n) => set(resizeCycle(cycle, n))}
            />
          </div>
          <div>
            <label htmlFor={id}>{t("rules.sch.cycleStart")}</label>
            <DateInput id={id} value={cycle.start} onChange={(start) => set({ ...cycle, start })} />
          </div>
          <div>
            <label>{t("rules.sch.today")}</label>
            <div className="sch-val">
              {today < 0 ? "—" : t("rules.sch.cycleDay", { n: today + 1, all: cycle.length })}
            </div>
          </div>
        </div>
      </fieldset>
      <IntervalRows
        schedule={schedule}
        onChange={onChange}
        rows={cycle.days.map((_, i) => ({
          at: { list: "cycle", n: i },
          label: t("rules.sch.dayN", { n: i + 1 }),
          today: i === today,
          now: i === today ? minuteOf(now) : null,
          carry: carryOf(cycle.days[(i + cycle.length - 1) % cycle.length]),
        }))}
      />
    </>
  );
}

/** Отдельные даты. */
export function DatesEditor({ schedule, now, onChange }: EditorProps) {
  const t = useT();
  const intl = useIntl();
  const text = useScheduleText();
  const { dates } = schedule;
  const today = iso(now);
  const set = (next: typeof dates) => onChange?.({ ...schedule, dates: next });
  const add = () => {
    const last = byDate(dates).at(-1)?.date;
    set([...dates, { date: iso(addDays(last ? dateOf(last) : now, 1)), intervals: [["09:00", "18:00"]] }]);
  };
  return (
    <>
      {dates.length ? (
        <IntervalRows
          schedule={schedule}
          onChange={onChange}
          rows={dates.map(({ date }, i) => ({
            at: { list: "dates", n: i },
            label: date ? text.shortDate(dateOf(date)) : "—",
            today: date === today,
            now: date === today ? minuteOf(now) : null,
            before: (
              <div className="sch-dt">
                <DateInput
                  aria-label={t("rules.sch.dateN", { n: i + 1 })}
                  value={date}
                  disabled={!onChange}
                  onChange={(to) => set(dates.map((x, n) => (n === i ? { ...x, date: to } : x)))}
                />
                <span className="sub">{date && intl.formatDate(wallMs(dateOf(date)), { weekday: "long" })}</span>
                {onChange && (
                  <button type="button" className="lk lk-act" onClick={() => set(dates.toSpliced(i, 1))}>
                    {t("rules.sch.dropDate")}
                  </button>
                )}
              </div>
            ),
          }))}
        />
      ) : (
        <p className="sub">{t("rules.sch.noDates")}</p>
      )}
      {onChange && (
        <div className="rl-foot">
          <Button small onClick={add}>
            <Icon name="plus" />
            {t("rules.sch.date")}
          </Button>
        </div>
      )}
    </>
  );
}

const SUN_NUMBERS = [
  ["offsetStartMin", 1],
  ["offsetEndMin", 1],
  ["lat", 0.01],
  ["lon", 0.01],
  ["utcOffsetHours", 1],
] as const;

/** По солнцу. */
export function SunEditor({ schedule, now, onChange }: EditorProps) {
  const t = useT();
  const id = useId();
  const text = useScheduleText();
  const { astro } = schedule;
  const set = (next: Partial<typeof astro>) => onChange?.({ ...schedule, astro: { ...astro, ...next } });
  const spans = ownDay({ ...schedule, overrides: [], valid: { from: "", to: "" } }, [], now).spans;
  const time = (x: Sun) => (typeof x === "number" ? hm(x) : "—");
  return (
    <>
      <fieldset disabled={!onChange} style={{ display: "contents" }}>
        <div className="g sch-g3">
          <div>
            <label htmlFor={id}>{t("rules.sch.sun.window")}</label>
            <select
              id={id}
              value={astro.window}
              onChange={(e) => set({ window: e.target.value === "day" ? "day" : "night" })}
            >
              <option value="night">{t("rules.sch.sun.night")}</option>
              <option value="day">{t("rules.sch.sun.day")}</option>
            </select>
          </div>
          {SUN_NUMBERS.map(([name, step]) => (
            <div key={name}>
              <label htmlFor={id + name}>{t(`rules.sch.sun.${name}`)}</label>
              <input
                id={id + name}
                type="number"
                step={step}
                value={astro[name]}
                onChange={(e) => {
                  if (Number.isFinite(e.target.valueAsNumber)) set({ [name]: e.target.valueAsNumber });
                }}
              />
            </div>
          ))}
        </div>
      </fieldset>
      <p className="sub">{t("rules.sch.sun.hint")}</p>
      <div className="sch-rows">
        <Ruler />
        <div className="sch-row today">
          <div className="sch-lab">{t("rules.sch.todayRow")}</div>
          <div className="sch-bar ro">
            <Blocks list={spans} carry={[]} now={minuteOf(now)} />
          </div>
          <div className="sch-ivs sub">
            {t("rules.sch.sun.times", { rise: time(sun(now, astro, true)), set: time(sun(now, astro, false)) })}
            {spans.map(([a, b]) => ` · ${hm(a)}–${hm(b)}, ${text.duration(Math.min(b - a, DAY_MIN))}`)}
          </div>
        </div>
      </div>
    </>
  );
}
