import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useIntl } from "react-intl";
import { listLicenses } from "../../../core/api/gen/contract";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { shown } from "../../../core/draft/draft";
import { covers, editUnit, useDrafts } from "../../../core/draft/drafts";
import { useT } from "../../../core/i18n/I18n";
import { isWritable } from "../../../core/kinds/abilities";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { useFieldError } from "../../../form/errorText";
import { useNames } from "../../../form/RefField";
import { useUnitSchema } from "../../../form/useUnitSchema";
import { Button } from "../../../ui/Button";
import { Confirm } from "../../../ui/Confirm";
import { Icon } from "../../../ui/Icon";
import { checkPoints, type Check, type Point } from "./calibration";
import { NumberBox } from "./NumberBox";
import { MODES, trackingOf, type Mode, type Overview, type Tracking } from "./tracking";

const PATH = ["properties", "tagTrack"];
export function useTracking(unit: Unit): Tracking {
  const draft = useDrafts((s) => s.drafts[unit.uid]);
  return shown(unit, draft, PATH) ?? {};
}
/** Сколько точек нужно: меньше и больше сервер не примет. */
function useLimits(unit: Unit) {
  const schema = useUnitSchema(unit)?.properties?.["tagTrack"];
  const points = schema?.properties?.["overviews"]?.items?.properties?.["points"];
  return { min: points?.minItems ?? 6, max: points?.maxItems ?? 10 };
}
/** Сколько обзорных камер привязано. */
export function useBound(unit: Unit): number {
  const limits = useLimits(unit);
  const { overviews = [] } = useTracking(unit);
  return overviews.filter((o) => !checkPoints(o.points, limits).block.length).length;
}

/** Слежение Tag&Track Pro: порядок, время на объекте, обзорные камеры. */
export function TagTrack({ unit }: { unit: Unit }) {
  const t = useT();
  const errorText = useFieldError();
  const { can } = useSystem();
  const tracking = useTracking(unit);
  const errors = useDrafts((s) => s.errors[unit.uid])?.filter((e) => covers(e, PATH));
  const { mode, objectTimeSec, overviews } = trackingOf(tracking);
  const locked = !can("patchUnit") || !isWritable(unit, "tagTrack");
  const inTurn = mode !== "off" && mode !== "manual";
  const ready = useBound(unit);
  const set = (change: Tracking) => editUnit(unit, PATH, { ...tracking, ...change });
  return (
    <>
      <div className="tt-top">
        <label className="tt-f">
          {t("cam.track.mode")}
          <select value={mode} disabled={locked} onChange={(e) => set({ mode: e.target.value as Mode })}>
            {MODES.map((m) => (
              <option key={m} value={m}>
                {t(`cam.track.${m}`)}
              </option>
            ))}
          </select>
          <small>{t(`cam.track.${mode}.hint`)}</small>
        </label>
        <label className={inTurn ? "tt-f" : "tt-f dim"}>
          {t("cam.track.time")}
          <NumberBox
            value={objectTimeSec}
            min={1}
            max={600}
            unit={t("cam.ptz.secUnit")}
            disabled={locked || !inTurn}
            onChange={(sec) => set({ objectTimeSec: sec })}
          />
          <small>{t(inTurn ? "cam.track.timeHint" : "cam.track.timeOff")}</small>
        </label>
        {can("listLicenses") && <Licenses domainId={unit.domainId ?? null} />}
      </div>
      {errors?.map((e) => (
        <p key={e.field} className="cv-bad" role="alert">
          {errorText(e)}
        </p>
      ))}
      {mode !== "off" && !ready && (
        <p className="nt tt-note">
          <Icon name="triangle-alert" />
          {t(overviews.length ? "cam.track.notBound" : "cam.track.noOverview")}
        </p>
      )}
      <div className="tt-ovh">
        {t("cam.track.overviews")}
        <span>{t("cam.track.bound", { n: ready, all: overviews.length })}</span>
      </div>
      <Overviews
        unit={unit}
        overviews={overviews}
        locked={locked}
        onRemove={(uid) => set({ overviews: overviews.filter((o) => o.uid !== uid) })}
      />
    </>
  );
}

function Licenses({ domainId }: { domainId: string | null }) {
  const t = useT();
  const { data, isError, refetch } = useQuery({
    queryKey: ["licenses", domainId],
    queryFn: () => listLicenses(domainId === null ? {} : { domainId }),
  });
  if (isError)
    return (
      <div className="tt-f">
        {t("cam.track.licenses")}
        <p className="sub tt-lic bad">
          {t("cam.track.licError")}{" "}
          <button type="button" className="lk" onClick={() => void refetch()}>
            {t("common.retry")}
          </button>
        </p>
      </div>
    );
  if (!data) return null;
  const license = data.items.find((l) => l.kind === "tagTrackPro");
  return (
    <div className="tt-f">
      {t("cam.track.licenses")}
      <p className={license ? "sub tt-lic" : "sub tt-lic bad"}>
        {license && <Icon name="lock" size={13} />}
        {license
          ? license.total === null
            ? t("cam.track.licUsed", { used: license.used })
            : t("cam.track.lic", { used: license.used, total: license.total })
          : t("cam.track.noLic")}
      </p>
    </div>
  );
}

/** Что с калибровкой обзорной камеры. */
function useCheckText({ min }: { min: number }) {
  const t = useT();
  const intl = useIntl();
  return ({ points, checkedAt }: Overview, { block, error }: Check): string => {
    const n = points.length;
    if (block.length) return n < min ? t("cam.track.few", { n, min }) : t("cam.track.line");
    const one = { minimumFractionDigits: 1, maximumFractionDigits: 1 };
    const deg = error === null ? "" : intl.formatNumber(error, one);
    return t(checkedAt ? "cam.track.checked" : "cam.track.unchecked", { n, deg });
  };
}

const [WIDTH, HEIGHT] = [480, 270];
/** Где в кадре обзорной камеры стоят точки калибровки. */
function CalibrationMap({ points, bad }: { points: readonly Point[]; bad: readonly number[] }) {
  return (
    <div className="tt-thumb" style={{ cursor: "default" }} aria-hidden="true">
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} width="100%" height="100%" style={{ display: "block" }}>
        {points.map(({ x, y }, i) => (
          <g key={i} transform={`translate(${x * WIDTH} ${y * HEIGHT})`}>
            <circle r={11} fill={bad.includes(i) ? "#e07b00" : "#0a6cff"} stroke="#fff" strokeWidth={2} />
            <text fill="#fff" fontSize={12} fontWeight={700} textAnchor="middle" dominantBaseline="central">
              {i + 1}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

interface OverviewsProps {
  unit: Unit;
  overviews: Overview[];
  locked: boolean;
  onRemove: (uid: string) => void;
}
function Overviews({ unit, overviews, locked, onRemove }: OverviewsProps) {
  const t = useT();
  const names = useNames(overviews.map((o) => o.uid));
  const limits = useLimits(unit);
  const checkText = useCheckText(limits);
  const [asked, setAsked] = useState<Overview | null>(null);
  const nameOf = (o: Overview) => names.get(o.uid) ?? o.uid;
  return (
    <>
      <ul className="tt-cards">
        {overviews.map((o) => {
          const check = checkPoints(o.points, limits);
          const ok = !check.block.length;
          return (
            <li key={o.uid} className={ok ? "tt-card" : "tt-card off"}>
              <CalibrationMap points={o.points} bad={check.bad} />
              <div className="tt-card-b">
                <div className="tt-card-h">
                  <span className={ok ? (o.checkedAt ? "tt-st ok" : "tt-st") : "tt-st bad"} aria-hidden="true">
                    <Icon name={ok ? (o.checkedAt ? "circle-check" : "clock") : "triangle-alert"} />
                  </span>
                  <b title={nameOf(o)}>{nameOf(o)}</b>
                  <span className={ok ? "tt-chip ok" : "tt-chip bad"}>
                    {t(ok ? "cam.track.isBound" : "cam.track.isNotBound")}
                  </span>
                </div>
                <div className={ok ? "tt-card-t" : "tt-card-t cv-bad"}>{checkText(o, check)}</div>
                {ok && check.warn[0] && (
                  <div className="tt-card-t cv-bad">
                    {check.warn[0] === "far"
                      ? t("cam.track.far", { n: check.bad.length, list: check.bad.map((i) => i + 1).join(", ") })
                      : t("cam.track.onePart")}
                  </div>
                )}
                {!locked && (
                  <div className="tt-card-a">
                    <Button
                      small
                      className="btn-icon"
                      title={t("cam.track.unbindHint")}
                      aria-label={t("cam.track.unbindOf", { name: nameOf(o) })}
                      onClick={() => setAsked(o)}
                    >
                      <Icon name="trash" />
                    </Button>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {asked && (
        <Confirm
          danger
          count={1}
          countText={t("cam.track.unbindCount")}
          title={t("cam.track.unbindAsk")}
          action={t("cam.track.unbind")}
          onConfirm={() => onRemove(asked.uid)}
          onClose={() => setAsked(null)}
        >
          <ul className="bk-del">
            <li>{t("cam.track.unbind1", { name: nameOf(asked) })}</li>
            <li>{t("cam.track.unbind2", { n: asked.points.length })}</li>
            <li>{t("cam.track.unbind3", { name: nameOf(asked) })}</li>
            <li>{t("cam.track.unbind4")}</li>
          </ul>
        </Confirm>
      )}
    </>
  );
}
