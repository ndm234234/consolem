import { useId } from "react";
import { useT } from "../../core/i18n/I18n";
import { type Settings } from "../../form/detectors/family";
import { ClassChips, Help } from "../../form/detectors/rows";
import { hasExclusions, type Sub, type SubRules } from "../../form/detectors/shapes";
import type { Frame } from "../../form/detectors/useFrame";
import { isLine } from "../../form/detectors/zones";
import type { FieldSchema } from "../../form/schema";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { A2aDirection, LineParts, MultiParts, SubAreas } from "./SubKinds";
import { UnattendedNote, TimeRows, SubSize, More } from "./SubParts";

export interface Props {
  sub: Sub;
  settings: Settings;
  schema: FieldSchema;
  frame: Frame;
  /** Свои области и исключения: что разрешает вид поддетектора */
  rules: SubRules;
  /** Открыть размер объекта у детектора */
  onSize: () => void;
}
/** Настройки поддетектора. */
export function SubEditor({ sub, settings, schema, frame, rules, onSize }: Props) {
  const t = useT();
  const id = useId();
  const { values, set } = sub;
  const { locked } = settings;
  const kind = values["subdetectorKind"];
  const extra = hasExclusions(kind, rules);
  const tracked = settings.values["trackedObjectsMax"];
  const cap = typeof tracked === "number" && Number.isInteger(tracked) ? tracked : null;
  return (
    <>
      {kind === "abandoned" && <UnattendedNote settings={settings} />}
      <div className="dw-f">
        <label htmlFor={id}>{t("card.name")}</label>
        <input
          id={id}
          type="text"
          className="dw-txt"
          value={sub.name}
          disabled={locked}
          onChange={(e) => sub.rename(e.target.value)}
        />
      </div>
      {isLine(kind) && <LineParts sub={sub} schema={schema} locked={locked} />}
      <SubAreas sub={sub} frame={frame} rules={rules} locked={locked} />
      {(!isLine(kind) || extra) && (
        <Help>
          {t(
            isLine(kind)
              ? "det.sub.exHelp"
              : kind === "multi" && extra
                ? "det.sub.multiHelp"
                : extra
                  ? "det.sub.areaExHelp"
                  : kind === "a2a"
                    ? "det.sub.areas2Help"
                    : "det.sub.areaHelp",
          )}
        </Help>
      )}
      {kind === "a2a" && schema.properties?.["direction"] && <A2aDirection sub={sub} locked={locked} />}
      <TimeRows sub={sub} locked={locked} />
      {kind === "multi" && <MultiParts sub={sub} schema={schema} cap={cap} locked={locked} />}
      {kind !== "mask" && (
        <>
          <div className="dw-f">
            <label>{t("det.classes")}</label>
            <ClassChips value={values["classes"]} disabled={locked} onChange={(v) => set("classes", v)} />
          </div>
          {schema.properties?.["objectSize"] && <SubSize sub={sub} settings={settings} onSize={onSize} />}
          <More sub={sub} locked={locked} />
        </>
      )}
      {!locked && (
        <div className="dw-row">
          <Button small onClick={sub.remove}>
            <Icon name="trash" />
            {t(sub.fresh ? "det.sub.drop" : "det.sub.remove")}
          </Button>
        </div>
      )}
    </>
  );
}
