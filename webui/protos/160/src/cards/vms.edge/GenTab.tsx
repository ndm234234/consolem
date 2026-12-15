import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { isRecordMode } from "../../form/storage/recording";
import { Choice, Fixed, Input } from "../../form/storage/inputs";
import { useSizeText } from "../../form/storage/size";
import { SizeField } from "../../form/storage/SizeField";
import { Refusals, useEdits } from "../../form/storage/useEdits";
import type { EdgeDevice } from "../../form/storage/useEdgeDevices";
import { UnitBadge } from "../../form/UnitBadge";
import { str } from "../../form/storage/volume";
import { UnitRow } from "../../tree/UnitRow";

/** Вкладка «Хранилище»: имя, объём, чья это карта. */
export function GenTab({ unit, device }: { unit: Unit; device: EdgeDevice | undefined }) {
  const t = useT();
  const sizeText = useSizeText();
  const edits = useEdits(unit);
  const own = edits.can("sizeBytes");
  const mode = device?.owner.properties["recordMode"];
  return (
    <>
      <section className="card">
        <div className="ch">{t("edge.title")}</div>
        <div className="cb">
          <UnitBadge unit={unit} />
          <Refusals unit={unit} />
          <div className="g" style={{ marginBlockStart: 10 }}>
            {edits.can("name") ? (
              <Input label="card.name" value={edits.name} onChange={edits.rename} />
            ) : (
              <Fixed label="card.name" value={unit.name} />
            )}
            {own ? (
              <SizeField
                label="rec.edge.size"
                bytes={edits.get("sizeBytes")}
                onChange={(v) => edits.set("sizeBytes", v)}
              />
            ) : (
              <Fixed label="rec.edge.size" value={sizeText(unit.properties["sizeBytes"])} />
            )}
            {edits.can("recordMode") && (
              <Choice
                label="arc.mode"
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
        </div>
      </section>
      {device && !device.onRecorder && (
        <section className="card">
          <div className="ch">{t("edge.gen.camera")}</div>
          <div className="cb">
            <UnitRow unit={device.owner} sub={isRecordMode(mode) && t(`rec.mode.${mode}`)} />
          </div>
        </section>
      )}
    </>
  );
}
