import type { ReactNode } from "react";
import { LANGUAGES } from "../../core/i18n/languages";
import { useT } from "../../core/i18n/I18n";
import { useText } from "../../core/i18n/useText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Chips } from "../../form/Chips";
import { OneOf } from "../../ui/OneOf";
import { Segment } from "../../ui/Segment";
import { toast } from "../../ui/toasts";
import { DeviceSelect } from "./DeviceSelect";
import { knownPresets } from "./watermark";
import { useShownDomains } from "./useSettings";
import { Input } from "./Input";
import type { Setting } from "./settings";
import { parsePoint, parseRanges, rangeText, unitOf, UNITS } from "./values";
import { eventNames, useSettingText } from "./useSettingText";
import "./about.css";

interface Props {
  /** «Обзор…» у поля */
  browse?: ReactNode;
  setting: Setting;
  value: unknown;
  readOnly: boolean;
  /** Почему поле сейчас не изменить */
  tip?: string | undefined;
  onChange: (value: unknown) => void;
}

/** Поле опции. Неактивное поле мыши не слышит: причину показывает обёртка. */
export function Control({ tip, ...props }: Props) {
  return tip === undefined ? (
    <Field {...props} />
  ) : (
    <span className="op-tip" title={tip}>
      <Field {...props} />
    </span>
  );
}
/** Пишет, когда правка закончена. */
function Field({ setting, value, readOnly, browse, onChange }: Omit<Props, "tip">) {
  const t = useT();
  const textOf = useSettingText();
  const text = useText();
  const presets = knownPresets(useShownDomains());
  const { control, min = 0, max } = setting;
  const label = t(setting.label);
  const common = { "aria-label": label, disabled: readOnly };
  switch (control.type) {
    case "bool":
      return (
        <>
          <button
            type="button"
            className={value === true ? "sw op-sw on" : "sw op-sw"}
            role="switch"
            aria-checked={value === true}
            {...common}
            onClick={() => {
              onChange(value !== true);
            }}
          />
          <span className="op-swt">{t(value === true ? "opt.on" : "opt.off")}</span>
        </>
      );
    case "device":
      return (
        <DeviceSelect
          aria-label={label}
          control={control}
          value={typeof value === "string" ? value : ""}
          onChange={onChange}
        />
      );
    case "watermark":
    case "language":
    case "select": {
      const known: (readonly [string, string])[] =
        control.type === "select"
          ? control.options.map(([v, key]) => [v, t(key)])
          : control.type === "watermark"
            ? presets.map((p) => [p.id, text(p.label)])
            : LANGUAGES.map((l) => [l.code, l.name]);
      const now = typeof value === "string" ? value : typeof setting.initial === "string" ? setting.initial : "";
      if (control.type === "select" && control.about) {
        const about = Object.entries(control.about).filter(([v]) => known.some(([id]) => id === v));
        return (
          <>
            <Segment
              label={label}
              options={known.map(([id, name]) => ({ id, label: name }))}
              value={now}
              disabled={readOnly}
              onChange={onChange}
            />
            <div className="op-note op-about">
              <OneOf show={now} of={Object.fromEntries(about.map(([v, key]) => [v, t(key)]))} />
            </div>
          </>
        );
      }
      return (
        <select
          {...common}
          value={now}
          onChange={(e) => {
            onChange(e.target.value);
          }}
        >
          {!known.some(([v]) => v === now) && <option value={now}>{now || t("common.notSet")}</option>}
          {known.map(([v, name]) => (
            <option key={v} value={v}>
              {name}
            </option>
          ))}
        </select>
      );
    }
    case "events":
      return <Events label={label} value={value} readOnly={readOnly} onChange={onChange} />;
    case "text": {
      const now = typeof value === "string" ? value : "";
      const field = <Input {...common} className="op-in op-txt" value={now} onDone={onChange} />;
      return browse && !readOnly ? (
        <span className="gb-in">
          {field}
          {browse}
        </span>
      ) : (
        field
      );
    }
    case "secret":
      return (
        <Input
          {...common}
          className="op-in op-txt"
          type="password"
          // Новый пароль ждёт «Применить»; пустое поле — оставить прежний
          value={typeof value === "string" ? value : ""}
          onDone={onChange}
        />
      );
    case "list":
      return (
        <Input
          {...common}
          className="op-in op-txt"
          value={Array.isArray(value) ? value.map(rangeText).join(", ") : ""}
          onDone={(v) => {
            const ranges = parseRanges(v);
            if (ranges) onChange(ranges);
            // Набранное остаётся в поле, как у чисел: его можно поправить
            else toast(t("opt.ipAllow.help"));
          }}
        />
      );
    case "point":
      return (
        <Input
          {...common}
          className="op-in op-txt"
          value={textOf(setting, value, "")}
          onDone={(v) => {
            const point = v.trim() ? parsePoint(v) : null;
            if (point || !v.trim()) onChange(point);
            // Набранное остаётся в поле, как у чисел: его можно поправить
            else toast(t("opt.center.help"));
          }}
        />
      );
    case "duration":
      return <Duration {...common} min={min} max={max ?? Infinity} value={Number(value)} onChange={onChange} />;
    case "number": {
      const unset = control.unset !== undefined && value === null;
      const off = unset || (control.off !== undefined && !Number(value));
      const none = control.unset ?? control.off;
      const unit = control.unit && t(control.unit);
      return (
        <>
          <span className={off ? "op-num op-off" : "op-num"}>
            <Input
              {...common}
              disabled={readOnly || off}
              className="op-in"
              type="number"
              min={min}
              max={max}
              value={off || value === undefined || value === null ? "" : String(Number(value))}
              onDone={(v) => {
                const n = Number(v.replace(",", "."));
                // Ноль у числа с «без предела» — снять предел, как в старой
                if (v !== "" && ((control.off && n === 0) || (n >= min && n <= (max ?? Infinity))))
                  onChange(Math.round(n));
                // Набранное остаётся в поле: его можно поправить
                else
                  toast(
                    `${label}: ${
                      max === undefined
                        ? t("opt.atLeast", { min })
                        : unit
                          ? t("opt.rangeUnit", { min, max, unit })
                          : t("opt.range", { min, max })
                    }`,
                  );
              }}
            />
            {unit && <span className="op-unit">{unit}</span>}
          </span>
          {none && (
            <label className="op-chk">
              <input
                type="checkbox"
                checked={off}
                disabled={readOnly}
                onChange={() => {
                  onChange(off ? setting.initial || min : control.unset === undefined ? 0 : null);
                }}
              />
              {t(none)}
            </label>
          )}
        </>
      );
    }
  }
}

interface DurationProps {
  "aria-label": string;
  disabled: boolean;
  min: number;
  max: number;
  value: number;
  onChange: (value: number) => void;
}
function Duration({ min, max, value, onChange, ...common }: DurationProps) {
  const t = useT();
  const unit = unitOf(value);
  const text = (sec: number) => `${String(sec / unitOf(sec))} ${t(`opt.unit.${unitOf(sec)}`)}`;
  const set = (n: number, u: number) => {
    const sec = n * u;
    const fits = Number.isInteger(sec) && sec >= min && sec <= max;
    if (fits) onChange(sec);
    // Набранное остаётся в поле: его можно поправить
    else toast(t("opt.durRange", { lo: text(min), hi: text(max) }));
  };
  return (
    <span className="op-num">
      <Input
        {...common}
        type="number"
        className="op-in"
        value={String(value / unit)}
        onDone={(v) => {
          set(v === "" ? NaN : Number(v.replace(",", ".")), unit);
        }}
      />
      <select
        className="op-unit-sel"
        aria-label={t("opt.timeUnit")}
        disabled={common.disabled}
        value={unit}
        onChange={(e) => {
          set(value / unit, Number(e.target.value));
        }}
      >
        {UNITS.toReversed().map((u) => (
          <option key={u} value={u}>
            {t(`opt.unit.${u}`)}
          </option>
        ))}
      </select>
    </span>
  );
}

function Events({ label, value, readOnly, onChange }: Omit<Props, "setting" | "tip"> & { label: string }) {
  const t = useT();
  const text = useText();
  const { kinds } = useSystem();
  const chosen = Array.isArray(value) ? value.map(String) : [];
  const all = eventNames(kinds, text);
  const options = [...all].map(([id, name]) => ({ id, label: name }));
  if (readOnly)
    return <span className="sub">{chosen.map((id) => all.get(id) ?? id).join(", ") || t("copy.nothing")}</span>;
  return <Chips label={label} options={options} value={chosen} onChange={onChange} />;
}
