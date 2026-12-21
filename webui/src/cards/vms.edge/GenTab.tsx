import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useNav } from "../../core/nav/nav";
import { isRecordMode, modeWord } from "../../form/storage/recording";
import { Choice, Fixed, Input } from "../../form/storage/inputs";
import { useSizeText } from "../../form/storage/size";
import { SizeField } from "../../form/storage/SizeField";
import { Refusals, useEdits } from "../../form/storage/useEdits";
import { useEdgeSend } from "../../form/storage/useEdgeSend";
import type { EdgeDevice } from "../../form/storage/useEdgeDevices";
import { UnitBadge } from "../../form/UnitBadge";
import { str } from "../../form/storage/volume";
import { UnitRow } from "../../tree/UnitRow";
import { Card } from "../../ui/Card";

/** Вкладка «Хранилище»: имя, объём, чья это карта. */
export function GenTab({ unit, device }: { unit: Unit; device: EdgeDevice | undefined }) {
  const t = useT();
  const sizeText = useSizeText();
  const edits = useEdits(unit);
  const own = edits.can("sizeBytes");
  const mode = device?.owner.properties["recordMode"];
  const send = useEdgeSend(device?.owner, device?.onRecorder ?? false);
  const go = useNav((s) => s.go);
  return (
    <>
      <Card title={t("edge.title")}>
        <UnitBadge unit={unit} />
        <Refusals unit={unit} />
        <div className="g" style={{ marginBlockStart: 10 }}>
          {edits.can("name") ? (
            <Input label="card.name" field="name" value={edits.name} onChange={edits.rename} />
          ) : (
            <Fixed label="card.name" value={unit.name} />
          )}
          {own ? (
            <SizeField
              label="rec.edge.size"
              field="sizeBytes"
              bytes={edits.get("sizeBytes")}
              onChange={(v) => edits.set("sizeBytes", v)}
            />
          ) : (
            <Fixed label="rec.edge.size" value={sizeText(unit.properties["sizeBytes"])} />
          )}
          {edits.can("recordMode") && (
            <Choice
              label="arc.mode"
              field="recordMode"
              value={str(edits.get("recordMode"))}
              options={[
                { id: "backup", label: t("arc.mode.backup") },
                { id: "always", label: t("arc.mode.always") },
              ]}
              onChange={(v) => edits.set("recordMode", v)}
            />
          )}
        </div>
        <p className="sub">{t(own ? "edge.gen.own" : "edge.gen.device")}</p>
        {send && (
          <p className="sub" data-edge-send={send.on ? "on" : "off"}>
            {t(`edge.send.${send.on ? "on" : "off"}${send.onRecorder ? "Recorder" : ""}`, { name: send.owner.name })}{" "}
            {!send.on && (
              <button
                type="button"
                className="lk lk-act"
                onClick={() => go({ app: "hw", node: send.owner.uid }, { link: true })}
              >
                {t(send.onRecorder ? "edge.send.openRecorder" : "edge.send.openCamera")}
              </button>
            )}
          </p>
        )}
      </Card>
      {device && !device.onRecorder && (
        <Card title={t("edge.gen.camera")}>
          <UnitRow
            unit={device.owner}
            sub={isRecordMode(mode) && t(modeWord(mode, !!device.owner.properties["archiveId"]))}
          />
        </Card>
      )}
    </>
  );
}
