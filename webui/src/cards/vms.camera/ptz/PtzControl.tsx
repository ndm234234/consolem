import { behindNat } from "../../../form/frame/nat";
import { useState } from "react";
import { useIntl } from "react-intl";
import { createAction } from "../../../core/api/action";
import { runUnitAction } from "../../../core/api/gen/contract";
import type { Unit, UnitActionRequest } from "../../../core/api/gen/contract.schemas";
import { useDrafts } from "../../../core/draft/drafts";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { useKept } from "../../../core/kept";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { UnitBadge } from "../../../form/UnitBadge";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { toast } from "../../../ui/toasts";
import { Joystick, LensButtons } from "./Joystick";
import type { Move } from "./lease";
import { Presets } from "./Presets";
import { LiveFrame, useTabPlayer } from "../frame/LiveFrame";
import { PtzOverlay } from "./PtzOverlay";
import { TourEditor, type TourEdit } from "./TourEditor";
import { TourList, useTours } from "./TourList";
import { readPresets } from "./tours";
import { useMove, type Mover } from "./useMove";
import { useSpeed } from "./useSpeed";

export type SideTab = "presets" | "tours";
interface Props {
  unit: Unit;
  hasTours: boolean;
  tab: SideTab;
  onTab: (tab: SideTab) => void;
}

/** Управление поворотом: кадр, джойстик, пресеты и туры. */
export function PtzControl({ unit, hasTours, tab, onTab }: Props) {
  const t = useT();
  const mover = useMove(unit.uid);
  const player = useTabPlayer(unit.uid);
  const [speed, setSpeed] = useSpeed();
  const [tour, setTour] = useKept<TourEdit | null>(`ptz.tour.${unit.uid}`, null);
  const nat = behindNat(unit);
  const off = unit.status?.link === "offline" || nat;
  return (
    <div className="cv-cq">
      <div className={tour ? "cv cv-has-ptz cv-editing" : "cv cv-has-ptz"}>
        <div className="card cv-main">
          <div className="ch cv-h">
            <span>{t("cam.ptz.control")}</span>
            <UnitBadge unit={unit} />
            <TestButton unit={unit} off={unit.status?.link === "offline"} />
          </div>
          <div className="cb">
            <LiveFrame unit={unit} player={player}>
              {!off && <PtzOverlay mover={mover} speed={speed / 10} />}
            </LiveFrame>
          </div>
        </div>
        <aside className="card cv-side">
          <div className="cv-side-in">
            {tour ? (
              <TourEditor key={tour.start.id} unit={unit} edit={tour} onEdit={setTour} />
            ) : (
              <>
                <TurnPanel mover={mover} speed={speed} off={off} nat={nat} onSpeed={setSpeed} />
                <section className="cv-sec cv-pre">
                  <SideTabs unit={unit} hasTours={hasTours} tab={tab} onTab={onTab} />
                  <div className="cv-tab-body">
                    {tab === "tours" ? (
                      <TourList unit={unit} onOpen={(start) => setTour({ start, tour: start })} />
                    ) : (
                      <Presets unit={unit} off={off} nat={nat} />
                    )}
                  </div>
                </section>
              </>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

function TestButton({ unit, off }: { unit: Unit; off: boolean }) {
  const t = useT();
  const problemText = useProblemText();
  const { kinds, can } = useSystem();
  const draft = useDrafts((s) => s.drafts[unit.uid]);
  const [busy, setBusy] = useState(false);
  if (!can("runUnitAction") || !kinds.get(unit.kind)?.actions?.some((a) => a.id === "ptz.test")) return null;
  const why = draft ? t("cam.ptz.applyFirst") : off ? t("cam.ptz.offline") : null;
  const test = async () => {
    setBusy(true);
    try {
      await createAction((body: UnitActionRequest) => runUnitAction(unit.uid, "ptz.test", body))({});
      toast(t("cam.ptz.tested"));
    } catch (e) {
      toast(t("cam.ptz.testFailed", { reason: problemText(e) }));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button small busy={busy} disabled={why !== null} title={why ?? t("cam.ptz.testHint")} onClick={() => void test()}>
      {t("cam.ptz.test")}
    </Button>
  );
}

interface TurnProps {
  mover: Mover;
  speed: number;
  off: boolean;
  nat: boolean;
  onSpeed: (speed: number) => void;
}
function TurnPanel({ mover, speed, off, nat, onSpeed }: TurnProps) {
  const t = useT();
  const [folded, setFolded] = useKept("ptz.folded", false);
  return (
    <section className={folded ? "cv-sec cv-ptz folded" : "cv-sec cv-ptz"}>
      <div className="cv-sec-h">
        <button
          type="button"
          className="cv-fold"
          aria-expanded={!folded}
          title={t(folded ? "cam.ptz.unfold" : "cam.ptz.fold")}
          onClick={() => setFolded(!folded)}
        >
          <Icon name="chevron-right" />
          {t("cam.ptz.turn")}
        </button>
        <span className="cv-fold-hint sub" aria-hidden={!folded}>
          {t("cam.ptz.dragHint")}
        </span>
        <span className="cv-ptz-say sub" aria-live="polite">
          <Say move={mover.move} />
        </span>
      </div>
      <div className="cv-ptz-body" inert={folded}>
        <div className="cv-ptz-in">
          <div className="cv-ptz-row">
            <Joystick mover={mover} speed={speed / 10} off={off} />
            <LensButtons mover={mover} speed={speed / 10} off={off} />
          </div>
          <label className="cv-speed">
            {t("cam.ptz.speed")}
            <input
              type="range"
              min={1}
              max={10}
              value={speed}
              disabled={off}
              onChange={(e) => onSpeed(Number(e.target.value))}
            />
            <output>{speed}</output>
          </label>
          {off && <p className="sub cv-ptz-off">{t(nat ? "cam.ptz.nat" : "cam.ptz.offlineText")}</p>}
        </div>
      </div>
    </section>
  );
}

const DIRECTIONS = [
  ["upLeft", "up", "upRight"],
  ["left", null, "right"],
  ["downLeft", "down", "downRight"],
] as const;
/** Что камера делает: «вправо · 50 %». */
function Say({ move }: { move: Move | null }) {
  const t = useT();
  const intl = useIntl();
  if (!move) return null;
  const { pan = 0, tilt = 0, zoom = 0, focus = 0, iris = 0 } = move;
  const dir = DIRECTIONS[1 - Math.sign(tilt)]?.[1 + Math.sign(pan)];
  if (dir)
    return t("cam.ptz.say", {
      dir: t(`cam.ptz.dir.${dir}`).toLocaleLowerCase(intl.locale),
      n: Math.round(Math.min(1, Math.hypot(pan, tilt)) * 100),
    });
  if (zoom) return t(zoom > 0 ? "cam.ptz.zoomIn" : "cam.ptz.zoomOut");
  if (focus) return t(focus > 0 ? "cam.ptz.focusNear" : "cam.ptz.focusFar");
  if (iris) return t(iris > 0 ? "cam.ptz.irisOpen" : "cam.ptz.irisClose");
  return null;
}

function SideTabs({ unit, hasTours, tab, onTab }: Props) {
  const t = useT();
  const tours = useTours(unit);
  const n = readPresets(unit.properties["presets"]).length;
  const max = unit.properties["presetMax"];
  const tabs = [
    { id: "presets", label: t("cam.ptz.presets"), count: max ? t("cam.ptz.ofMax", { n, max: Number(max) }) : n },
    ...(hasTours ? ([{ id: "tours", label: t("cam.tour.list"), count: tours.length }] as const) : []),
  ] as const;
  return (
    <div className="cv-tabs" role="tablist" aria-label={t("cam.ptz.tabs")}>
      {tabs.map(({ id, label, count }) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={tab === id}
          tabIndex={tab === id ? 0 : -1}
          onClick={() => onTab(id)}
          onKeyDown={(e) => {
            if (!hasTours || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
            e.preventDefault();
            const next = id === "presets" ? e.currentTarget.nextElementSibling : e.currentTarget.previousElementSibling;
            if (next instanceof HTMLElement) next.focus();
            onTab(id === "presets" ? "tours" : "presets");
          }}
        >
          {label} <span>{count}</span>
        </button>
      ))}
    </div>
  );
}
