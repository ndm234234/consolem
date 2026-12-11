import { useState } from "react";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import type { Point } from "../../frame/geometry";
import type { Settings } from "../family";
import { ModeZones } from "../ModeZones";
import { zoneModeOf } from "../zoneMode";
import { copyTargets, copyZones, editWizard, type WizardDraft } from "./draft";
import { needsLine, type Choice } from "./plan";
import { zoneOf, zoneText, type Zone, type ZoneShape } from "./zone";
import { ZoneCanvas } from "./ZoneCanvas";

/** Как смотрят на кадр: это одно на все камеры. */
export interface Look {
  frozen: boolean;
  hidden: boolean;
}
interface Props {
  camera: Unit;
  choice: Choice;
  draft: WizardDraft;
  settings: Settings;
  all: readonly Unit[];
  look: Look;
  onLook: (look: Look) => void;
  onPick: (uid: string) => void;
  onNext: () => void;
}
/** Зона одной камеры на её кадре. */
export function CameraZones({ camera, choice, draft, settings, all, look, onLook, onPick, onNext }: Props) {
  const t = useT();
  const drawn = draft.zones[camera.uid];
  const zone = zoneOf(drawn?.values["zone"]);
  const line = choice.values["detectorKind"] === "linecross";
  // Зоны других видов (драка, запрещённое направление…) рисует редактор окна детектора
  const mode = zoneModeOf(settings);
  const shapes: readonly ZoneShape[] = !settings.has("zone") || mode ? [] : line ? ["line"] : ["rect", "polygon"];
  // Встали на камеру без зоны — рисовать можно сразу
  const first = shapes[0] ?? null;
  const [shape, setShape] = useState(zone ? null : first);
  const [points, setPoints] = useState<readonly Point[]>([]);
  const start = (next: ZoneShape | null) => {
    setShape(next);
    setPoints([]);
  };
  const put = (next: Zone | null) => {
    settings.set("zone", next ?? undefined);
    start(next ? null : first);
  };
  const uids = all.map((c) => c.uid);
  const others = copyTargets(draft, camera.uid, uids).length;
  const after = all.slice(all.indexOf(camera) + 1);
  const next = after.find((c) => !draft.zones[c.uid]) ?? after[0];
  const hidden = look.hidden && !shape;
  return (
    <div className="dc-z-main">
      <div className="dc-z-head">
        <b>{camera.name}</b>
        {` · ${choice.name}`}
      </div>
      <div className="dc-z-frz">
        <Button
          small
          className={look.frozen ? "on" : ""}
          aria-pressed={look.frozen}
          title={t(look.frozen ? "det.frame.resumeHint" : "det.frame.freezeHint")}
          onClick={() => onLook({ ...look, frozen: !look.frozen })}
        >
          <Icon name={look.frozen ? "play" : "pause"} size={14} />
          {t(look.frozen ? "det.frame.resume" : "det.frame.freeze")}
        </Button>
        <Button
          small
          className={hidden ? "on" : ""}
          aria-pressed={hidden}
          disabled={shape !== null}
          title={t(shape ? "det.wz.hideBusy" : "det.wz.hideHint")}
          onClick={() => onLook({ ...look, hidden: !look.hidden })}
        >
          <Icon name={hidden ? "eye" : "eye-off"} size={14} />
          {t(hidden ? "det.wz.showZone" : "det.wz.hideZone")}
        </Button>
      </div>
      {mode && <ModeZones camera={camera} settings={settings} frozen={look.frozen} hidden={hidden} />}
      {!mode && (
        <ZoneCanvas
          camera={camera}
          zone={zone}
          shape={shape}
          points={points}
          onPoints={setPoints}
          onZone={put}
          frozen={look.frozen}
          hidden={hidden}
        />
      )}
      {needsLine(choice, drawn) && <div className="nt">{t("det.wz.needLine")}</div>}
      {!mode && (
        <p className="sub">
          {shape
            ? t(shape === "polygon" ? "det.wz.drawPoints" : "det.wz.drawDrag")
            : first
              ? t("det.wz.zoneIs", { zone: zoneText(zone, t) })
              : t("det.hint.other")}
        </p>
      )}
      <div className="dc-z-acts">
        {shapes.map((s) => (
          <Button key={s} small primary={s === shape} onClick={() => start(s === shape ? null : s)}>
            {t(`det.wz.${s}`)}
          </Button>
        ))}
        {shape === "polygon" && (
          <Button small disabled={points.length < 3} onClick={() => put({ shape, points })}>
            {t("det.wz.closeShape")}
          </Button>
        )}
        {first && (
          <Button small disabled={!zone} onClick={() => put(null)}>
            {t("det.wz.clearZone")}
          </Button>
        )}
        <span className="tfoot-gap" />
        {others > 0 && (
          <Button
            small
            onClick={() => {
              editWizard((d) => copyZones(d, camera, uids));
              onNext();
            }}
          >
            {t("det.wz.copyTo", { n: others })}
          </Button>
        )}
        {next && (
          <Button small primary={drawn !== undefined} onClick={() => onPick(next.uid)}>
            {t(drawn ? "det.wz.nextCamera" : "det.wz.skipCamera")}
          </Button>
        )}
      </div>
      {others > 0 && <p className="sub dc-note">{t("det.wz.copyAbout")}</p>}
    </div>
  );
}
