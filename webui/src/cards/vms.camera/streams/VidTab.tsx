import { useState } from "react";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { same, shown } from "../../../core/draft/draft";
import { useDrafts } from "../../../core/draft/drafts";
import { useT } from "../../../core/i18n/I18n";
import { useKept } from "../../../core/kept";
import { useNav } from "../../../core/nav/nav";
import { EditSections, type EditSection } from "../../../form/EditSections";
import type { Areas } from "../../../form/frame/areas";
import type { FieldSchema } from "../../../form/schema";
import { useCameraSections } from "../useCameraSections";
import { UnitBadge } from "../../../form/UnitBadge";
import { denialOf } from "../../../core/kinds/rights";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { Icon } from "../../../ui/Icon";
import { captionsOf } from "../frame/caption";
import { CaptionEditor } from "../frame/CaptionEditor";
import { FisheyeCircle } from "../frame/FisheyeCircle";
import { LiveFrame, useTabPlayer } from "../frame/LiveFrame";
import { MaskEditor, maskAreas } from "../frame/MaskEditor";
import { useMaskLook } from "../frame/useMaskLook";
import { ModeLine } from "../ModeLine";
import { useCameraParts } from "../useChildren";
import { withAfter } from "../withAfter";
import { StreamPick } from "./StreamPick";
import { useStreamsSection } from "./useStreamsSection";

interface Props {
  unit: Unit;
  schema: FieldSchema;
}
const NONE: Unit[] = [];
/** Коротко о разделе — и в заголовке, и в оглавлении. */
const summed = (sum: string) => ({
  sum,
  mark: (
    <span className="sub" style={{ fontWeight: 400 }}>
      {sum}
    </span>
  ),
});

/** Вкладка «Видео»: потоки, изображение, маска и надписи. */
export function VidTab({ unit, schema }: Props) {
  const t = useT();
  const { can } = useSystem();
  const go = useNav((s) => s.go);
  const draft = useDrafts((s) => s.drafts[unit.uid]);
  const parts = useCameraParts(unit.uid);
  const streams = parts?.streams ?? NONE;
  const streamsSection = useStreamsSection(unit, streams);
  // Недорисованная область ждёт и на других вкладках; готовые — сразу в плане, один выбор области — нет
  const [drawn, setDrawn] = useKept<Areas | null>(`cam.mask.${unit.uid}`, null);
  const [picked, setPicked] = useState<Areas | null>(null);
  const masks = maskAreas(shown(unit, draft, ["properties", "privacyMasks"]));
  const kept = drawn ?? picked;
  // Области в плане стали другими («Отменить», «Сбросить») — выбор и рисование уже не о них
  const mask = kept && same(kept.areas, masks) ? kept : null;
  const setMask = (next: Areas | null) => {
    setPicked(next);
    setDrawn(next?.started.length ? next : null);
  };
  const look = useMaskLook(unit).look;
  const player = useTabPlayer(unit.uid);
  const driver = useCameraSections(unit, schema, "vid").map((s): EditSection =>
    s.id === "group.camera.panorama"
      ? withAfter(s, <FisheyeCircle unit={unit} schema={schema} streams={streams} player={player} />)
      : s,
  );
  if (!parts) return null;
  const video: EditSection = {
    id: "video",
    title: t("cam.vid.video"),
    plain: true,
    body: (
      <div className="cv-cq">
        <div className="cv">
          <section className="card cv-main" aria-label={t("cam.vid.video")}>
            <div className="ch cv-h">
              <span>{t("cam.vid.video")}</span>
              <UnitBadge unit={unit} />
            </div>
            <div className="cb">
              <LiveFrame unit={unit} player={player} />
              {streams.length > 0 && <StreamPick camera={unit} streams={streams} player={player} />}
            </div>
          </section>
        </div>
      </div>
    ),
  };
  const areas = (mask?.areas ?? masks).length;
  const items: EditSection[] = [];
  if (unit.properties["ptz"] === true)
    items.push({
      id: "ptz",
      title: "",
      plain: true,
      body: (
        <div className="nt ptz-to">
          <Icon name="crosshair" />
          <span>{t("cam.vid.ptz")}</span>
          <button
            type="button"
            className="lk"
            onClick={() => go({ app: "hw", node: unit.uid, tab: "ptz" }, { link: true })}
          >
            {t("cam.vid.openPtz")}
          </button>
        </div>
      ),
    });
  items.push(...(can("startUnitLive") ? [video] : []));
  // Без права на камеру свойства потоков не видны, как в Axxon One
  if (!denialOf(unit, "edit")) items.push(streamsSection);
  items.push(...driver);
  if (schema.properties?.["privacyMasks"])
    items.push({
      id: "mask",
      title: t("cam.mask"),
      ...summed(t("cam.mask.sum", { n: areas, look: t(`cam.mask.look.${look}`) })),
      body: <MaskEditor unit={unit} schema={schema} player={player} edited={mask} onEdit={setMask} />,
      onUndo: () => setMask(null),
    });
  if (schema.properties?.["overlayTexts"])
    items.push({
      id: "text",
      title: t("cam.text"),
      ...summed(t("cam.text.sum", { n: captionsOf(shown(unit, draft, ["properties", "overlayTexts"])).length })),
      body: <CaptionEditor unit={unit} schema={schema} player={player} />,
    });
  return (
    <>
      <ModeLine unit={unit} schema={schema} tab="vid" />
      <EditSections unit={unit} page="camera.vid" items={items} />
    </>
  );
}
