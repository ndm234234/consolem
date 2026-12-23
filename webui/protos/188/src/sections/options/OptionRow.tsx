import { useEffect, useState, type ReactNode } from "react";
import { useT } from "../../core/i18n/I18n";
import { ChangedMark } from "../../form/ChangedMark";
import { useTreeFilter } from "../../tree/filter";
import { Marked } from "../../ui/Marked";
import type { Setting } from "./settings";
import { useSettingText } from "./useSettingText";
import "./options188.css";

const FLASH_MS = 2200;

interface Props {
  setting: Setting;
  /** Значение не по умолчанию */
  changed: boolean;
  /** Правка ждёт «Применить» */
  edited?: boolean;
  /** У доменов разные значения */
  differs?: boolean;
  /** Сюда пришли из поиска */
  flash: boolean;
  children: ReactNode;
}
/** Строка опции: подпись с пометками и поле. */
export function OptionRow({ setting, changed, edited = false, differs = false, flash, children }: Props) {
  const t = useT();
  const textOf = useSettingText();
  const q = useTreeFilter((s) => s.q);
  const [lit, setLit] = useState(flash);
  useEffect(() => {
    const timer = setTimeout(() => {
      setLit(false);
    }, FLASH_MS);
    return () => {
      clearTimeout(timer);
    };
  }, []);
  return (
    <div
      className={["op-row", differs && "op-row-diff", lit && "set-flash"].filter(Boolean).join(" ")}
      ref={(el) => {
        if (lit) el?.scrollIntoView({ block: "center" });
      }}
    >
      <div className="op-l">
        <div className="op-lb">
          <Marked text={t(setting.label)} q={q} />
          {edited && <ChangedMark />}
          {changed && (
            <span className="op-bd op-bd-ch" title={t("opt.initial", { x: textOf(setting, setting.initial) })}>
              {t("opt.notDefault")}
            </span>
          )}
          {setting.reload && (
            <span className="op-bd" title={t("opt.reloadTip")}>
              {t("opt.reload")}
            </span>
          )}
          {differs && <span className="op-bd op-bd-diff">{t("opt.differs")}</span>}
        </div>
        {setting.help && (
          <div className="op-h">
            <Marked text={t(setting.help)} q={q} />
          </div>
        )}
      </div>
      <div className="op-c">{children}</div>
    </div>
  );
}
