import { useRef, useState } from "react";
import { isPoint } from "../../../form/frame/geometry";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { same, shown } from "../../../core/draft/draft";
import { editUnit, useDrafts } from "../../../core/draft/drafts";
import { useT } from "../../../core/i18n/I18n";
import type { MessageKey } from "../../../core/i18n/languages";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { useNav } from "../../../core/nav/nav";
import type { FieldSchema } from "../../../form/schema";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { toast } from "../../../ui/toasts";
import { FrameStage } from "../../../form/frame/FrameStage";
import type { Point } from "../../../form/frame/geometry";
import type { Player } from "../../../core/video/player";
import { MASK_COLOR, MaskShapes } from "./MaskShapes";
import { useMaskLook } from "./useMaskLook";
import { useFrameVideo } from "./useFrameVideo";
import {
  clearAreas,
  closeArea,
  context,
  down,
  key,
  move,
  openAreas,
  pickArea,
  pickTool,
  removeArea,
  up,
  type Areas,
} from "../../../form/frame/areas";

const PATH = ["properties", "privacyMasks"];
const REFUSAL = {
  fewPoints: "cam.mask.fewPoints",
  manyPoints: "cam.mask.manyPoints",
  manyAreas: "cam.mask.manyAreas",
} as const;

/** Области из свойства privacyMasks: [{points: [[x, y], …]}, …]. */
export function maskAreas(value: unknown): Point[][] {
  if (!Array.isArray(value)) return [];
  return value.map((m: { points?: unknown }) => (Array.isArray(m.points) ? m.points.filter(isPoint) : []));
}

/** Маска приватности: области на кадре. Правка — в черновик по «Добавить в план». */
interface Props {
  unit: Unit;
  schema: FieldSchema;
  player: Player;
  /** Правка, которой ещё нет в плане */
  edited: Areas | null;
  onEdit: (next: Areas | null) => void;
}
export function MaskEditor({ unit, schema, player, edited, onEdit }: Props) {
  const t = useT();
  const { video, modes, caption, take, offline } = useFrameVideo(player, unit);
  const { look } = useMaskLook(unit);
  const { can } = useSystem();
  const draft = useDrafts((s) => s.drafts[unit.uid]);
  const saved = maskAreas(shown(unit, draft, PATH));
  const [view, setView] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const field = schema.properties?.["privacyMasks"] as (FieldSchema & Sized) | undefined;
  const limits = { areas: field?.maxItems ?? 16, points: field?.items?.properties?.["points"]?.maxItems ?? 64 };
  const mask = edited ?? openAreas(saved);
  const dirty = !same(mask.areas, saved);
  const canEdit = can("patchUnit");
  const set = (next: Areas) => {
    if (next === mask) return;
    if (next.refusal) toast(t(REFUSAL[next.refusal], limits));
    onEdit({ ...next, refusal: null });
  };
  const pick = (next: Areas) => {
    setView(false);
    set(next);
    stage.current?.focus({ preventScroll: true });
  };
  const add = () => {
    editUnit(unit, PATH, mask.areas.length ? mask.areas.map((points) => ({ points })) : saved.length ? [] : undefined);
    onEdit(null);
    toast(t("cam.mask.added", { n: mask.areas.length }));
  };
  return (
    <div className="pm-grid">
      <div className="pm-left">
        <div className="dw-tools">
          {canEdit && (
            <>
              <span className="sub dw-tools-l">{t("cam.mask.draw")}</span>
              {(["poly", "rect"] as const).map((tool) => (
                <Button
                  key={tool}
                  small
                  className={mask.tool === tool ? "on" : ""}
                  aria-pressed={mask.tool === tool}
                  onClick={() => pick(pickTool(mask, tool))}
                >
                  <i className="dw-sw" style={{ background: MASK_COLOR }} />
                  {t(`cam.mask.${tool}`)}
                </Button>
              ))}
            </>
          )}
          {modes}
          <span className="dw-lay">
            <Button
              small
              className={view ? "on" : ""}
              aria-pressed={view}
              title={t("cam.mask.viewHint")}
              onClick={() => {
                setView(!view);
                onEdit(edited && openAreas(edited.areas));
              }}
            >
              <Icon name={view ? "eye-off" : "eye"} />
              {t("cam.frame.asOperator")}
            </Button>
          </span>
        </div>
        <FrameStage
          ref={stage}
          behind={video}
          over={<span className="pm-frame-t">{caption}</span>}
          label={t("cam.mask.frame")}
          className={mask.tool ? "pm-stage draw" : "pm-stage"}
          {...(canEdit &&
            !view && {
              onDown: (at, hit) => set(down(mask, at, hit, limits)),
              onMove: (at) => set(move(mask, at)),
              onUp: () => mask.drag && set(up(mask, limits)),
              onDouble: () => set(closeArea(mask, limits)),
              onContext: (hit) => set(context(mask, hit, limits)),
              onKey: (name, shiftKey) => {
                const next = key(mask, name, shiftKey, limits);
                if (next) set(next);
                return next !== null;
              },
            })}
        >
          <MaskShapes black={look === "black"} mask={mask} view={view} maxPoints={limits.points} />
        </FrameStage>
        {offline && <p className="sub pm-off">{t("cam.mask.offline")}</p>}
        <div className="pm-under">
          <p className="sub dw-hint">{t(hintOf(mask, view))}</p>
          {take(t("cam.frame.take"), t("cam.mask.takeHint"))}
        </div>
      </div>
      <div className="pm-right">
        <div className="pm-h">
          {t("cam.mask.areas")}
          {canEdit && mask.areas.length > 1 && (
            <button type="button" className="lk pm-clr" onClick={() => set(clearAreas(mask))}>
              {t("cam.frame.removeAll")}
            </button>
          )}
        </div>
        <div className="pm-list">
          {mask.areas.map((area, i) => {
            const name = t("cam.mask.area", { n: i + 1 });
            return (
              <div key={i} className={mask.area === i ? "pm-row on" : "pm-row"}>
                <i className="dw-sw" style={{ background: MASK_COLOR }} />
                <button
                  type="button"
                  className="lk"
                  aria-pressed={mask.area === i}
                  onClick={() => pick(pickArea(mask, i))}
                >
                  {name}
                </button>
                <span className="sub">{t("cam.mask.points", { n: area.length })}</span>
                <span className="tfoot-gap" />
                {canEdit && (
                  <Button
                    small
                    className="pm-del"
                    title={t("cam.mask.removeHint")}
                    aria-label={t("cam.mask.remove", { name })}
                    onClick={() => set(removeArea(mask, i))}
                  >
                    <Icon name="trash" />
                  </Button>
                )}
              </div>
            );
          })}
          {!mask.areas.length && <p className="sub pm-empty">{t("cam.mask.empty")}</p>}
        </div>
        <WhoSees unit={unit} />
        {canEdit && (
          <div className="pm-acts">
            <Button primary disabled={!dirty} onClick={add}>
              {t("sections.toPlan")}
            </Button>
            <Button disabled={!dirty} onClick={() => onEdit(null)}>
              {t("cam.frame.undo")}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
interface Sized {
  maxItems?: number;
  items?: { properties?: Record<string, { maxItems?: number }> };
}

function hintOf({ tool, started, point, area, areas }: Areas, view: boolean): MessageKey {
  if (view) return "cam.mask.hint.view";
  if (tool === "poly" || tool === "rect") return started.length ? `cam.mask.hint.${tool}More` : `cam.mask.hint.${tool}`;
  if (point !== null) return "cam.mask.hint.point";
  if (area !== null) return "cam.mask.hint.area";
  return areas.length ? "cam.mask.hint.any" : "cam.mask.hint.none";
}

function WhoSees({ unit }: { unit: Unit }) {
  const t = useT();
  const { domain, look } = useMaskLook(unit);
  const { apps } = useSystem();
  const go = useNav((s) => s.go);
  return (
    <div className="nt pm-who">
      <div className="pm-h">{t("cam.mask.who")}</div>
      <ul>
        <li>{t("cam.mask.where")}</li>
        <li>{t("cam.mask.whoSees")}</li>
        <li>
          {t("cam.mask.look", { domain: domain ? ` «${domain.name}»` : "" })} <b>{t(`cam.mask.look.${look}`)}</b>
          {". "}
          {apps.some((a) => a.id === "sys") && (
            <button type="button" className="lk" onClick={() => go({ app: "sys", option: "sec.mask" }, { link: true })}>
              {t("cam.mask.openOption")}
            </button>
          )}
        </li>
      </ul>
    </div>
  );
}
