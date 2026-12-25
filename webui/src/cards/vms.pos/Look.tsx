import { useQuery } from "@tanstack/react-query";
import { useId } from "react";
import { useT } from "../../core/i18n/I18n";
import { unitQuery } from "../../core/units/queries";
import { Card } from "../../ui/Card";
import { NumberDone } from "../../ui/NumberDone";
import { asStrings, fullColor } from "./receiptText";
import type { Pos } from "./usePos";

const STYLES = ["bold", "italic", "underline", "strikeout"] as const;

/** «Вид титров»: шрифт и цвета. */
export function Look({ pos }: { pos: Pos }) {
  const t = useT();
  const id = useId();
  const { value, set, open, schema } = pos;
  const style = asStrings(value("overlayFontStyle"));
  const { minimum = 0.02, maximum = 0.5 } = schema.properties?.["overlayFontHeight"] ?? {};
  const font = pos.font;
  const clear = Number(value("overlayBgTransparency") ?? 0);
  return (
    <Card title={t("pos.look")}>
      <div className="g">
        <div data-field="overlayFont">
          <label htmlFor={`${id}font`}>{t("pos.f.overlayFont")}</label>
          <select
            id={`${id}font`}
            value={font}
            disabled={!open("overlayFont")}
            onChange={(e) => set("overlayFont", e.target.value)}
          >
            {useFonts(pos, font).map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        </div>
        <div data-field="overlayFontHeight">
          <label htmlFor={`${id}size`}>{t("pos.height")}</label>
          <NumberDone
            id={`${id}size`}
            min={minimum * 100}
            max={maximum * 100}
            value={Math.round(pos.lineHeight * 100)}
            disabled={!open("overlayFontHeight")}
            onDone={(v) =>
              set("overlayFontHeight", v === "" ? undefined : Math.min(maximum, Math.max(minimum, Number(v) / 100)))
            }
          />
        </div>
        <div data-field="overlayFontStyle">
          <label>{t("pos.f.overlayFontStyle")}</label>
          <div className="pos-sty" role="group" aria-label={t("pos.f.overlayFontStyle")}>
            {STYLES.map((s) => {
              const on = style.includes(s);
              return (
                <button
                  key={s}
                  type="button"
                  className={`btn s pos-sty-${s}${on ? " on" : ""}`}
                  aria-pressed={on}
                  aria-label={t(`pos.v.overlayFontStyle.${s}`)}
                  title={t(`pos.v.overlayFontStyle.${s}`)}
                  disabled={!open("overlayFontStyle")}
                  onClick={() =>
                    set(
                      "overlayFontStyle",
                      STYLES.filter((x) => (x === s ? !on : style.includes(x))),
                    )
                  }
                >
                  {t(`pos.style.${s}`)}
                </button>
              );
            })}
          </div>
        </div>
        {(["overlayColor", "overlayBg"] as const).map((name) => (
          <div key={name} data-field={name}>
            <label htmlFor={id + name}>{t(`pos.f.${name}`)}</label>
            <input
              id={id + name}
              type="color"
              value={fullColor(value(name))}
              disabled={!open(name)}
              onChange={(e) => set(name, e.target.value)}
            />
          </div>
        ))}
        <div className="pos-range" data-field="overlayBgTransparency">
          <label htmlFor={`${id}clear`}>{t("pos.clear", { n: clear })}</label>
          <input
            id={`${id}clear`}
            type="range"
            min={0}
            max={100}
            step={5}
            value={clear}
            disabled={!open("overlayBgTransparency")}
            onChange={(e) => set("overlayBgTransparency", Number(e.target.value))}
          />
        </div>
      </div>
    </Card>
  );
}

/** Шрифты знает сервер источника. */
function useFonts({ value }: Pos, now: string): string[] {
  const serverId = value("serverId");
  const uid = typeof serverId === "string" ? serverId : "";
  const { data } = useQuery({ ...unitQuery(uid), enabled: uid !== "" });
  const fonts = asStrings(data?.properties["fonts"]);
  return fonts.includes(now) ? fonts : [now, ...fonts];
}
