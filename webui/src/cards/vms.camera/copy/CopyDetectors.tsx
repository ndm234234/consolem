import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { optionsOf } from "../../../form/detectors/family";
import { useTypeText } from "../../../form/detectors/useTypeText";
import { StepTitle } from "../../../form/StepTitle";

interface Props {
  /** Камера-источник: имена её встроенных детекторов */
  camera: Unit;
  all: Unit[];
  value: Unit[];
  onChange: (next: Unit[]) => void;
}
/** Детекторы — поштучно. */
export function CopyDetectors({ camera, all, value, onChange }: Props) {
  const t = useT();
  const typeText = useTypeText();
  const uids = new Set(value.map((d) => d.uid));
  const every = value.length === all.length;
  const isBuiltin = (d: Unit) => d.properties["builtin"] === true;
  // Вид — как в старой (detKindText): встроенный — именем шаблона камеры, аналитика — её видом
  const kindOf = (d: Unit) =>
    (isBuiltin(d) && optionsOf(camera).find((o) => o.template === d.properties["template"])?.name) || typeText(d);
  return (
    <section className="cp-col">
      <StepTitle n={2}>
        {t("copy.detectors")}
        <span className="cp-h-cnt">{t("copy.of", { n: value.length, all: all.length })}</span>
      </StepTitle>
      <label className="cp-tools cp-all">
        <input
          type="checkbox"
          className="cp-dets-all"
          checked={every}
          ref={(el) => {
            if (el) el.indeterminate = value.length > 0 && !every;
          }}
          onChange={() => onChange(every ? [] : all)}
        />
        <span>{t(every ? "copy.unpickDets" : "copy.allDetectors")}</span>
      </label>
      <div className="cp-det-list">
        {all.map((d) => {
          const { sensitivity } = d.properties;
          return (
            <label key={d.uid} className="cp-det">
              <input
                type="checkbox"
                checked={uids.has(d.uid)}
                onChange={(e) => onChange(e.target.checked ? [...value, d] : value.filter((x) => x.uid !== d.uid))}
              />
              <span className="cp-det-nm">
                {d.name}
                <small>
                  {[kindOf(d), typeof sensitivity === "number" && t("copy.sensitivity", { n: sensitivity })]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
              </span>
              <Tag builtin={isBuiltin(d)} />
            </label>
          );
        })}
      </div>
      <p className="sub cp-src">
        {t("copy.det.notCopied")} <Tag /> {t("copy.anyModel")}
        {all.some(isBuiltin) && (
          <>
            , <Tag builtin /> {t("copy.ownModel")}
          </>
        )}
        .
      </p>
    </section>
  );
}

function Tag({ builtin = false }: { builtin?: boolean }) {
  const t = useT();
  return (
    <span
      className={builtin ? "cp-det-tag bi" : "cp-det-tag"}
      title={t(builtin ? "copy.builtinTip" : "copy.serverTip")}
    >
      {t(builtin ? "copy.builtin" : "copy.onServer")}
    </span>
  );
}
