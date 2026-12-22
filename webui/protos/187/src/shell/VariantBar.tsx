import { useT } from "../core/i18n/I18n";
import { useNav } from "../core/nav/nav";
import { setVariant, useVariant, VARIANTS } from "../core/variant";
import "./variantBar.css";

/** Только в прототипе: варианты вида журнала. */
export function VariantBar() {
  const t = useT();
  const variant = useVariant();
  const app = useNav((s) => s.place.app);
  if (app !== "log") return null;
  return (
    <div className="va-bar" role="note">
      <span className="va-ti">{t("variant.title")}</span>
      <span className="rl-seg">
        {VARIANTS.map((v, i) => (
          <button
            key={v}
            type="button"
            className={v === variant ? "on" : undefined}
            aria-pressed={v === variant}
            onClick={() => setVariant(v)}
          >
            {i + 1}. {t(`variant.${v}`)}
          </button>
        ))}
      </span>
      <span className="va-note">{t(`variant.${variant}.note`)}</span>
    </div>
  );
}
