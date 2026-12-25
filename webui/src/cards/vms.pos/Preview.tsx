import { useId, useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { RefField, useNames } from "../../form/RefField";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { Grow } from "../../ui/Grow";
import { Icon } from "../../ui/Icon";
import { NumberDone } from "../../ui/NumberDone";
import { toast } from "../../ui/toasts";
import { PRESETS, setSide, START_AREA, type Area } from "./area";
import { AreaFrame } from "./AreaFrame";
import { OtherServer, useElsewhere } from "./OtherServer";
import type { Pos } from "./usePos";

const SIDES = ["x", "y", "w", "h"] as const;

/** «Титры на камере»: камеры и зона титров на каждой. */
export function Preview({ pos, lines }: { pos: Pos; lines: readonly string[] }) {
  const t = useT();
  const id = useId();
  const { overlays, set, open, unit } = pos;
  const field = pos.schema.properties?.["overlays"];
  const [picked, setPicked] = useState<string | null>(null);
  const names = useNames(overlays.map((o) => o.cameraId));
  const now = overlays.find((o) => o.cameraId === picked) ?? overlays[0];
  const elsewhere = useElsewhere(pos);
  const isElsewhere = (uid: string) => elsewhere.cameras.some((c) => c.cameraId === uid);
  const add = (cameraId: string | undefined) => {
    if (cameraId === undefined) return;
    setPicked(cameraId);
    if (overlays.some((o) => o.cameraId === cameraId)) return;
    set("overlays", [...overlays, { cameraId, area: now?.area ?? START_AREA }]);
  };
  const setArea = (area: Area) =>
    set(
      "overlays",
      overlays.map((o) => (o === now ? { ...o, area } : o)),
    );
  return (
    <Card title={t("pos.preview")}>
      <div className="pos-cams" data-field="overlays">
        {overlays.map(({ cameraId }, i) => (
          <span
            key={cameraId}
            data-field={`overlays.${i}`}
            className={cameraId === now?.cameraId ? "pos-cam on" : "pos-cam"}
          >
            <button
              type="button"
              className="pos-cam-b"
              title={isElsewhere(cameraId) ? t("pos.elsewhere.chip") : undefined}
              onClick={() => setPicked(cameraId)}
            >
              {isElsewhere(cameraId) && (
                <span className="ic-warn-w">
                  <Icon name="triangle-alert" />{" "}
                </span>
              )}
              {names.get(cameraId) ?? cameraId}
            </button>
            <button
              type="button"
              className="pos-cam-x"
              disabled={!open("overlays")}
              aria-label={t("pos.dropCamera")}
              title={t("pos.dropCamera")}
              onClick={() =>
                set(
                  "overlays",
                  overlays.filter((o) => o.cameraId !== cameraId),
                )
              }
            >
              ×
            </button>
          </span>
        ))}
        {open("overlays") && overlays.length < (field?.maxItems ?? 16) && (
          <div role="group" aria-label={t("pos.addCamera")}>
            <RefField
              id={id}
              className="pos-cam-add"
              label={t("pos.addCamera")}
              schema={{ "x-ref": { implements: ["vms.camera/1"], scope: "domain" } }}
              value={[]}
              multiple={false}
              bad={false}
              empty={t("pos.plusCamera")}
              self={{ uid: unit.uid, domainId: unit.domainId ?? null }}
              onChange={([uid]) => add(uid)}
            />
          </div>
        )}
      </div>
      <Grow>
        <OtherServer {...elsewhere} />
      </Grow>
      {now ? (
        <AreaFrame
          key={now.cameraId}
          pos={pos}
          cameraId={now.cameraId}
          area={now.area}
          lines={lines}
          onChange={setArea}
        />
      ) : (
        <div className="vid pos-vid">
          <span className="sub">{t("pos.noCamera")}</span>
        </div>
      )}
      {now && (
        <>
          <p className="sub">{t("pos.drag")}</p>
          <div className="pos-presets">
            {PRESETS.map((p) => (
              <Button key={p.id} small disabled={!open("overlays")} onClick={() => setArea({ ...p.area })}>
                {t(`pos.preset.${p.id}`)}
              </Button>
            ))}
            {overlays.length > 1 && (
              <Button
                small
                disabled={!open("overlays")}
                onClick={() => {
                  set(
                    "overlays",
                    overlays.map((o) => ({ ...o, area: now.area })),
                  );
                  toast(t("pos.areaAllDone"));
                }}
              >
                {t("pos.areaAll")}
              </Button>
            )}
          </div>
          <div className="pos-nums">
            {SIDES.map((side) => (
              <label key={side} data-field={`overlays.${overlays.indexOf(now)}.area.${side}`}>
                {t(`pos.side.${side}`)}
                <NumberDone
                  min={0}
                  max={100}
                  value={Math.round(now.area[side] * 100)}
                  disabled={!open("overlays")}
                  onDone={(v) => setArea(setSide(now.area, side, Number(v)))}
                />
              </label>
            ))}
          </div>
        </>
      )}
      <p className="sub">{t("pos.example")}</p>
    </Card>
  );
}
