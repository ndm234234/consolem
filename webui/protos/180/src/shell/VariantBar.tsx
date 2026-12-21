import { useT } from "../core/i18n/I18n";
import { setVariant, useVariant, VARIANTS } from "../core/variant";
import "./variantBar.css";

/** Только в прототипе: варианты поведения папки. */
export function VariantBar() {
  const t = useT();
  const variant = useVariant();
  return (
    <div className="va-bar" role="note">
      <span className="va-ti">{t("variant.title")}</span>
      <span className="rl-seg">
        {VARIANTS.map((v) => (
          <button
            key={v}
            type="button"
            className={v === variant ? "on" : undefined}
            aria-pressed={v === variant}
            onClick={() => setVariant(v)}
          >
            {t(`variant.${v}`)}
          </button>
        ))}
      </span>
      <span className="va-note">{t(`variant.${variant}.note`)}</span>
    </div>
  );
}
