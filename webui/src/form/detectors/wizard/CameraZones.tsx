import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { Button } from "../../../ui/Button";
import type { Settings } from "../family";
import { ModeZones, type Look } from "../ModeZones";
import { copyTargets, copyZones, editWizard, type WizardDraft } from "./draft";
import { needsLine, type Choice } from "./plan";

export type { Look } from "../ModeZones";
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
/** Зона одной камеры на её кадре: фигуры правит редактор окна детектора, у всех видов (как в мастере старой). */
export function CameraZones({ camera, choice, draft, settings, all, look, onLook, onPick, onNext }: Props) {
  const t = useT();
  const drawn = draft.zones[camera.uid];
  const uids = all.map((c) => c.uid);
  const others = copyTargets(draft, camera.uid, uids).length;
  const after = all.slice(all.indexOf(camera) + 1);
  const next = after.find((c) => !draft.zones[c.uid]) ?? after[0];
  return (
    <div className="dc-z-main">
      <div className="dc-z-head">
        <b>{camera.name}</b>
        {` · ${choice.name}`}
      </div>
      <ModeZones
        key={camera.uid}
        camera={camera}
        settings={settings}
        look={look}
        onLook={onLook}
        note={needsLine(choice, drawn) && <div className="nt">{t("det.wz.needLine")}</div>}
        acts={
          <>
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
          </>
        }
      />
      {others > 0 && <p className="sub dc-note">{t("det.wz.copyAbout")}</p>}
    </div>
  );
}
