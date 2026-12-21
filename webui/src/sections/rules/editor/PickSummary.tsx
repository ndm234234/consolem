import { useT } from "../../../core/i18n/I18n";
import { Icon } from "../../../ui/Icon";
import { useDeviceWords, type Devices } from "../deviceMap";
import { WIDE } from "../model";
import type { TargetUse } from "../targetWords";
import type { RuleWords } from "../words";
import { isEventRef } from "./eventRef";
import { LinkDot } from "./LinkDot";
import type { Pick } from "./usePick";

interface Props {
  map: Devices;
  pick: Pick;
  kinds: readonly string[];
  words: RuleWords;
  /** Показан состав */
  all: boolean;
}

/** Итог выбора: что отмечено и сколько устройств выйдет. */
export function PickSummary(props: Props & { use: TargetUse; onAll: () => void }) {
  const { map, pick, kinds, words, use, all, onAll } = props;
  const t = useT();
  const { down } = useDeviceWords(map);
  const { value, chosen } = pick;
  const clear = (
    <button type="button" className="lk lk-act" onClick={pick.clear}>
      {t("rules.target.clear")}
    </button>
  );
  if (value.fromEvent)
    return (
      <p>
        <b>{t("rules.target.chosen")}:</b>{" "}
        {t(isEventRef(value) ? "rules.target.eventCamerasChosen" : "rules.target.fromEventChosen")} · {clear}
      </p>
    );
  if (!value.include.length && !value.gone.length) return <p className="sub">{t("rules.target.nothing")}</p>;
  const areas = value.include.flatMap((i) => (i.area === undefined ? [] : [{ area: i.area }]));
  const single = value.include.length - areas.length + value.gone.length;
  const except = value.exclude.length
    ? t("rules.target.exceptN", { what: words.countOf(value.exclude.length, kinds) })
    : "";
  const wide = use === "then" && chosen.length > WIDE;
  return (
    <>
      <p>
        <b>{t("rules.target.chosen")}:</b> {words.counts(areas, single, kinds)}
        {except} — {t("rules.target.total", { what: words.count(chosen.length, kinds) })}
        {down(chosen) && ` · ${down(chosen)}`} ·{" "}
        <button type="button" className="lk lk-act" aria-expanded={all} onClick={onAll}>
          {all ? t("rules.target.hideAll") : t("rules.target.showAll", { n: chosen.length })}
        </button>{" "}
        · {clear}
      </p>
      {wide && (
        <div className="nt bk-warn" role="alert">
          <Icon name="triangle-alert" /> {t("rules.target.wide", { what: words.countOf(chosen.length, kinds) })}
        </div>
      )}
    </>
  );
}

/** Пояснения и состав: прокручиваются вместе с деревом. */
export function PickTail({ map, pick, kinds, words, all }: Props) {
  const t = useT();
  const { where, anyOff } = useDeviceWords(map);
  const { value } = pick;
  if (value.fromEvent || !value.include.length) return null;
  const areas = value.include.flatMap((i) =>
    i.area !== undefined && map.byId.has(i.uid) ? [{ area: i.area, uid: i.uid }] : [],
  );
  const named = value.include.some((i) => i.area === undefined) || value.exclude.length > 0;
  return (
    <>
      {anyOff(pick.chosen) && <p className="sub rl-dis-nt">{t("rules.down.offNote")}</p>}
      {areas.length > 0 && (
        <ul className="rl-notes">
          {areas.map((a) => (
            <li key={a.uid}>
              {t("rules.target.areaNote", {
                area: words.areaNamed(a.area, map.byId.get(a.uid)?.name ?? ""),
                what: words.count(map.inArea(a.area, a.uid).length, kinds),
              })}
            </li>
          ))}
        </ul>
      )}
      {named && <p className="sub">{t("rules.target.fixed")}</p>}
      {all && (
        <>
          <div className="rl-complist" role="group" aria-label={t("rules.target.contents")}>
            {pick.members.map((u) => {
              const on = !value.exclude.includes(u.uid);
              return (
                <label className={on ? "rl-comp" : "rl-comp off"} key={u.uid}>
                  <input type="checkbox" checked={on} onChange={() => pick.setMember(u.uid, !on)} />
                  <LinkDot state={map.state(u)} />
                  <span>{u.name}</span>
                  <small>{where(u)}</small>
                </label>
              );
            })}
          </div>
          <p className="sub">{t("rules.target.excludeHint")}</p>
        </>
      )}
    </>
  );
}
