import { useAsked } from "../work/asked";
import { useState, type ReactNode } from "react";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { wallDate } from "../../../core/zone";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { Card, IconButton, PageHead } from "../parts";
import { useLists } from "../queries";
import { useScheduleText } from "../schedule/useScheduleText";
import { useNow } from "../../../core/now";
import { ModeRow } from "./ModeRow";
import { overlapOf } from "./overlap";
import { TurnOnDialog } from "./TurnOnDialog";
import { useModes } from "./useModes";
import { uuid } from "../../../core/uuid";

const PALETTE = ["teal", "purple", "magenta", "amber", "green"].map((c) => `var(--one-palette-${c})`);

/** «Режимы»: какой действует, что выключает, когда включается. */
export function ModesPage() {
  const t = useT();
  const { can } = useSystem();
  const text = useScheduleText();
  const { modes, current, schedules, groups } = useLists();
  const { name, bySchedule, offRules, save, toSchedule, until, nowText } = useModes();
  const now = useNow(30_000);
  // undefined — окно закрыто, null — «Обычная работа»
  const [turning, setTurning] = useState<string | null | undefined>();
  const [fresh, setFresh] = useState("");
  const mode = modes.find((m) => m.id === current?.modeId);
  const overlap = overlapOf(modes, schedules, groups, wallDate(now));
  const add = async () => {
    const label = t("rules.mode.new");
    const color = PALETTE.find((c) => !modes.some((m) => m.color === c)) ?? PALETTE[0] ?? null;
    const id = uuid();
    const added = { id, name: label, scheduleId: null, color, off: { all: false, ruleIds: [] } };
    if (await save((was) => [...was, added], t("rules.mode.added", { name: label }))) setFresh(id);
  };
  useAsked("modes", () => void add());
  const backLink = until && can("setModeCurrent") && (
    <button type="button" className="lk lk-act" onClick={() => void toSchedule()}>
      {t("rules.mode.toSchedule")}
    </button>
  );
  const planned = until && bySchedule(new Date(now))?.id;
  const nowCell = (id: string | null, disabled = false): ReactNode => {
    if ((current?.modeId ?? null) === id)
      return (
        <>
          <span className="um-on">{t("rules.mode.on")}</span>
          {(id !== null || until) && <div className="sub">{nowText}</div>}
          {backLink}
        </>
      );
    if (until && id !== null && planned === id)
      return <span className="sub">{t("rules.mode.replaced", { at: until })}</span>;
    return (
      can("setModeCurrent") && (
        <Button small disabled={disabled} onClick={() => setTurning(id)}>
          {t("rules.mode.turnOn")}
        </Button>
      )
    );
  };
  return (
    <>
      <PageHead title={t("rules.modes")} sub={t("rules.modes.sub")} />
      <div className="sc">
        <div className="card">
          <div className="cb mode-now">
            <span className="sch-sw lg" style={{ background: mode?.color ?? "var(--mu)" }} />
            <span>
              {t("rules.mode.now")} <b>{name(current?.modeId)}</b>
              {nowText && (
                <>
                  {" "}
                  <span className="sub">{`(${nowText})`}</span>
                </>
              )}
              {`. ${t("rules.mode.nowOff", { is: mode ? "yes" : "no", n: offRules(mode).length })}`}
              {until &&
                ` ${t("rules.mode.after", { at: until, name: name(bySchedule(new Date(until.getTime() + 1000))?.id) })}`}
            </span>
            {can("setModeCurrent") &&
              (until ? (
                <Button small onClick={() => void toSchedule()}>
                  {t("rules.mode.toSchedule")}
                </Button>
              ) : (
                mode && (
                  <Button small onClick={() => setTurning(null)}>
                    {t("rules.mode.usualPick")}
                  </Button>
                )
              ))}
          </div>
        </div>
        <Card
          title={t("rules.modes")}
          error={
            overlap &&
            t("rules.mode.overlap", {
              one: overlap.one.name,
              two: overlap.two.name,
              date: text.shortDate(overlap.at),
              at: overlap.at,
              to: overlap.to,
            })
          }
          actions={
            can("putModes") && (
              <Button small onClick={() => void add()}>
                <Icon name="plus" />
                {t("rules.mode")}
              </Button>
            )
          }
        >
          <table className="bk-t sch-mt2">
            <tbody>
              <tr>
                <th>{t("rules.mode")}</th>
                <th>{t("rules.mode.starts")}</th>
                <th>{t("rules.mode.offs")}</th>
                <th>{t("rules.mode.nowCol")}</th>
                <th />
              </tr>
              <BaseRow now={nowCell(null)} />
              {modes.map((m) => (
                <ModeRow key={m.id} mode={m} fresh={m.id === fresh} now={(off) => nowCell(m.id, off)} />
              ))}
            </tbody>
          </table>
          <p className="sub">{t("rules.modes.hint")}</p>
        </Card>
      </div>
      {turning !== undefined && <TurnOnDialog id={turning} onClose={() => setTurning(undefined)} />}
    </>
  );
}

/** «Обычная работа» — не режим, а его отсутствие: строка без настроек. */
function BaseRow({ now }: { now: ReactNode }) {
  const t = useT();
  return (
    <tr className="um-base">
      <td>
        <div className="sch-mn">
          <span className="sch-sw" style={{ background: "var(--mu)" }} />
          <b>{t("rules.mode.usual")}</b>
        </div>
        <div className="sub">{t("rules.mode.default")}</div>
      </td>
      <td>
        <select disabled aria-label={t("rules.mode.usualWhen")}>
          <option>{t("rules.mode.rest")}</option>
        </select>
        <div className="sub">{t("rules.mode.restHint")}</div>
      </td>
      <td>
        <select disabled aria-label={t("rules.mode.usualOff")}>
          <option>{t("rules.mode.nothing")}</option>
        </select>
        <div className="sub">{t("rules.mode.nothingHint")}</div>
      </td>
      <td>{now}</td>
      <td className="sch-ma">
        <IconButton
          icon="x"
          label={t("rules.mode.deleteLabel")}
          tip={t("rules.mode.usualStays")}
          disabled
          onClick={() => undefined}
        />
      </td>
    </tr>
  );
}
