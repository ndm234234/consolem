import { useId, type ReactNode } from "react";
import { useIntl } from "react-intl";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { isWritable } from "../../../core/kinds/abilities";
import type { MessageKey } from "../../../core/i18n/languages";
import type { FieldSchema } from "../../../form/schema";
import { NumberDone } from "../../../ui/NumberDone";
import { adviceFor } from "./advice";
import { DeviceValues } from "./StreamValues";
import { useStreamText } from "./useStreamText";
import { optionsOf, plain, type Get } from "./useStream";

interface Props {
  stream: Unit;
  streams: readonly Unit[];
  schema: FieldSchema;
  get: Get;
  set: (name: string, value: unknown) => void;
  /** Адрес RTSP: у основного — камеры, у остальных — свой */
  url: ReactNode;
  /** Консоль пишет параметры в камеру */
  send: boolean;
}
type Options = readonly (readonly [value: string | number, label: string])[];

/** Поля потока. Параметры самой камеры открыты, когда консоль пишет их в камеру. */
export function StreamEdit({ stream, streams, schema, get, set, url, send }: Props) {
  const t = useT();
  const intl = useIntl();
  const has = (name: string) => schema.properties?.[name] !== undefined;
  // Поле только для чтения — текстом: сервер правку не примет
  const can = (name: string) => has(name) && schema.properties?.[name]?.readOnly !== true && isWritable(stream, name);
  const profiles = optionsOf(get, "deviceProfileOptions");
  const resolutions = optionsOf(get, "resOptions").map(String);
  const gop = Number(get("gopFrames"));
  const seconds = Number(get("fps")) ? gop / Number(get("fps")) : 0;
  const vbr = get("bitrateMode") === "vbr";
  const mjpeg = get("codec") === "MJPEG";
  const select = (name: string, label: MessageKey, options: Options) => (
    <SelectField
      label={t(label)}
      value={plain(get(name))}
      options={options}
      onChange={(v) => set(name, typeof options[0]?.[0] === "number" ? Number(v) : v)}
    />
  );
  const number = (name: string, label: MessageKey, min: number, unit: string) => (
    <NumberField label={t(label)} value={Number(get(name)) || 0} min={min} unit={unit} onChange={(v) => set(name, v)} />
  );
  const check = (name: string, label: MessageKey, hint: MessageKey) =>
    can(name) && (
      <div className="cv-f cv-f-chk">
        <label>
          <input type="checkbox" checked={get(name) === true} onChange={(e) => set(name, e.target.checked)} />
          {t(label)}
        </label>
        <small className="sub">{t(hint)}</small>
      </div>
    );
  return (
    <div className="cv-g">
      <NumberOfStream stream={stream} streams={streams} get={get} set={set} />
      {url}
      {check("enabled", "cam.stream.enabled", "cam.stream.enabledHint")}
      {profiles.length > 0 &&
        can("deviceProfile") &&
        select("deviceProfile", "cam.stream.profile", [
          ["", t("cam.stream.byDriver")],
          ...[...new Set([...profiles.map(String), plain(get("deviceProfile"))])].filter(Boolean).map(same),
        ])}
      {send ? (
        <>
          {can("codec") && select("codec", "cam.stream.codec", CODECS.map(same))}
          {!mjpeg && can("codecProfile") && select("codecProfile", "cam.stream.codecProfile", PROFILES)}
          {!mjpeg && check("smartCodec", "cam.stream.smart", "cam.stream.smartHint")}
          {can("res") &&
            (resolutions.length ? (
              select("res", "cam.stream.res", [
                ["", "—"],
                ...[...new Set([plain(get("res")), ...resolutions])].filter(Boolean).map(same),
              ])
            ) : (
              <Labelled label={t("cam.stream.res")}>
                {(id) => (
                  <input
                    id={id}
                    value={plain(get("res"))}
                    placeholder="1920x1080"
                    onChange={(e) => set("res", e.target.value)}
                  />
                )}
              </Labelled>
            ))}
          {can("fps") && number("fps", "cam.stream.fps", 1, t("cam.stream.fpsUnit"))}
          {can("bitrateMode") &&
            select("bitrateMode", "cam.stream.mode", [
              ["vbr", t("cam.stream.vbr")],
              ["cbr", t("cam.stream.cbr")],
            ])}
          {can("bitrateKbps") &&
            number("bitrateKbps", vbr ? "cam.stream.maxBitrate" : "cam.stream.bitrate", 64, t("cam.stream.kbpsUnit"))}
          {vbr &&
            can("quality") &&
            select(
              "quality",
              "cam.stream.quality",
              QUALITY.map((q) => [q, t(`cam.stream.quality.${q}`)]),
            )}
          {can("gopFrames") &&
            number(
              "gopFrames",
              "cam.stream.gopEvery",
              1,
              seconds
                ? t("cam.stream.gopSec", { n: intl.formatNumber(seconds, { maximumFractionDigits: 1 }) })
                : t("cam.stream.gopUnit"),
            )}
          <DeviceValues get={get} shown={(name) => has(name) && !can(name)} />
        </>
      ) : (
        <DeviceValues get={get} shown={has} />
      )}
      {check("liveUse", "cam.stream.live", "cam.stream.liveHint")}
    </div>
  );
}
const CODECS = ["H.264", "H.265", "MJPEG"];
const PROFILES: Options = [
  ["baseline", "Baseline"],
  ["main", "Main"],
  ["high", "High"],
];
const QUALITY = [6, 5, 4, 3, 2, 1] as const;
const same = (v: string) => [v, v] as const;

/** Номер потока на устройстве: занятый номер потоки меняют между собой. */
function NumberOfStream({ stream, streams, get, set }: Pick<Props, "stream" | "streams" | "get" | "set">) {
  const t = useT();
  const id = useId();
  const now = get("streamingId");
  const list = optionsOf(get, "streamingIdOptions").map(Number);
  if (!list.length || !isWritable(stream, "streamingId")) return null;
  const options = [...new Set([...list, ...(typeof now === "number" ? [now] : [])])].sort((a, b) => a - b);
  const busy =
    now !== undefined &&
    now !== stream.properties["streamingId"] &&
    streams.find((s) => s !== stream && s.properties["streamingId"] === now);
  return (
    <div className="cv-f cv-f-sid">
      <label htmlFor={id}>{t("cam.stream.number")}</label>
      <select id={id} value={plain(now)} onChange={(e) => set("streamingId", Number(e.target.value))}>
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
      <small className="sub">{t("cam.stream.numberHint")}</small>
      {busy && (
        <small className="sub cv-sid-swap" role="status" style={{ display: "block" }}>
          {t("cam.stream.swap", { n: Number(now), name: busy.name })}
        </small>
      )}
    </div>
  );
}

function Labelled({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="cv-f">
      <label htmlFor={id}>{label}</label>
      {children(id)}
    </div>
  );
}

interface SelectProps {
  label: string;
  value: string;
  options: Options;
  onChange: (value: string) => void;
}
function SelectField({ label, value, options, onChange }: SelectProps) {
  return (
    <Labelled label={label}>
      {(id) => (
        <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
          {options.map(([v, text]) => (
            <option key={v} value={v}>
              {text}
            </option>
          ))}
        </select>
      )}
    </Labelled>
  );
}

interface NumberProps {
  label: string;
  value: number;
  min: number;
  unit: string;
  onChange: (value: number) => void;
}
function NumberField({ label, value, min, unit, onChange }: NumberProps) {
  return (
    <Labelled label={label}>
      {(id) => (
        <span className="cv-num">
          <NumberDone
            id={id}
            min={min}
            value={value || ""}
            onDone={(typed) => {
              const n = Math.round(Number(typed));
              // Пусто и ноль — прежнее значение
              if (n > 0) onChange(Math.max(min, n));
            }}
          />
          <small>{unit}</small>
        </span>
      )}
    </Labelled>
  );
}

/** Советы к параметрам потока. */
export function AdviceList({ get, main }: { get: Get; main: boolean }) {
  const t = useT();
  const text = useStreamText();
  const [res, fps, bitrateKbps, gopFrames] = ["res", "fps", "bitrateKbps", "gopFrames"].map(get);
  const list = adviceFor({ res, fps, bitrateKbps, gopFrames }, main);
  if (!list.length) return null;
  return (
    <ul className="cv-warn">
      {list.map((a) => (
        <li key={a.key}>
          {a.key === "cam.stream.lowBitrate" ? t(a.key, { res: a.res, rate: text.kbps(a.kbps) }) : t(a.key)}
        </li>
      ))}
    </ul>
  );
}
