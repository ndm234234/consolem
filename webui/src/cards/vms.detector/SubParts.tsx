import { useT } from "../../core/i18n/I18n";
import { SIZED, type Settings } from "../../form/detectors/family";
import { Help, NumberInput, NumberRow, SegRow, SizeRows, SwitchRow } from "../../form/detectors/rows";
import { percent, sizeOf, type Size } from "../../form/detectors/size";
import type { Sub } from "../../form/detectors/shapes";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { toast } from "../../ui/toasts";
import { type Props } from "./SubEditor";

export const num = (v: unknown, byDefault: number) => (typeof v === "number" ? v : byDefault);
const DAYS2 = 172_800;

/** Трекер не ищет оставленные предметы — поддетектор не сработает. */
export function UnattendedNote({ settings: { values, has, set, open } }: { settings: Settings }) {
  const t = useT();
  if (!has("detectUnattendedObjects") || values["detectUnattendedObjects"] !== false) return null;
  return (
    <div className="dw-warn" role="status">
      <Icon name="triangle-alert" />
      <div>
        <b>{t("det.sub.unattended")}</b>
        <p className="sub">{t("det.sub.unattendedWhy")}</p>
        {open("detectUnattendedObjects") && (
          <div className="dw-row">
            <Button
              small
              onClick={() => {
                set("detectUnattendedObjects", true, true);
                toast(t("det.sub.unattendedOn"));
              }}
            >
              {t("det.sub.unattendedFix")}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

/** Сколько объект должен пробыть, простоять или пролежать. */
export function TimeRows({ sub: { values, set, open } }: { sub: Sub }) {
  const t = useT();
  const kind = values["subdetectorKind"];
  const mode = values["timeMode"] === "lt" || values["timeMode"] === "eq" ? values["timeMode"] : "gt";
  const lost =
    values["lostObjectType"] === "left" || values["lostObjectType"] === "taken" ? values["lostObjectType"] : "any";
  const time = (label: string, min: number, help?: string) => (
    <NumberRow
      label={label}
      help={help}
      unit={t("det.sec")}
      min={min}
      max={DAYS2}
      disabled={!open("timeSec")}
      value={num(values["timeSec"], min)}
      onChange={(v) => set("timeSec", v)}
    />
  );
  const modes = (["gt", "lt", "eq"] as const).map((m) => [m, t(`det.time.${m}`)] as const);
  switch (kind) {
    case "dwell":
      return (
        <>
          <SegRow
            label={t("det.sub.dwell")}
            value={mode}
            options={modes}
            disabled={!open("timeMode")}
            onChange={(v) => set("timeMode", v)}
          />
          {time(t("det.time"), 0, t(mode === "gt" ? "det.sub.dwellLonger" : "det.sub.dwellOut"))}
        </>
      );
    case "a2a":
      return (
        <>
          <SegRow
            label={t("det.sub.a2a")}
            value={mode}
            options={modes.slice(0, 2)}
            disabled={!open("timeMode")}
            onChange={(v) => set("timeMode", v)}
          />
          {time(t("det.time"), 0, t("det.sub.a2aHelp"))}
        </>
      );
    case "stop":
      return time(t("det.sub.stop"), 1);
    case "abandoned":
      return (
        <>
          <SegRow
            label={t("det.sub.lost")}
            help={t(`det.sub.lostHelp.${lost}`)}
            value={lost}
            options={(["left", "taken", "any"] as const).map((x) => [x, t(`det.sub.lost.${x}`)] as const)}
            disabled={!open("lostObjectType")}
            onChange={(v) => set("lostObjectType", v)}
          />
          {time(t(lost === "taken" ? "det.sub.takenTime" : "det.sub.leftTime"), 1)}
        </>
      );
    default:
      return null;
  }
}

/** Размер объекта: как у детектора или свой. */
export function SubSize({ sub: { values, set, open }, settings, onSize }: Pick<Props, "sub" | "settings" | "onSize">) {
  const t = useT();
  const own = values["objectSize"] !== undefined && values["objectSize"] !== null;
  const limited = SIZED.includes(settings.family) && settings.has("objectSize");
  const parent = sizeOf(limited ? settings.values["objectSize"] : undefined);
  const seg = {
    label: t("det.size"),
    value: own ? "own" : "det",
    options: [
      ["det", t("det.sub.sizeDet")],
      ["own", t("det.sub.sizeOwn")],
    ],
    disabled: !open("objectSize"),
    onChange: (v: string) => set("objectSize", v === "own" ? parent : undefined),
  } as const;
  if (own)
    return (
      <SegRow {...seg} help={t(limited ? "det.sub.sizeOwnOfDet" : "det.sub.sizeOwnHelp")}>
        <SizeRows
          size={sizeOf(values["objectSize"])}
          disabled={!open("objectSize")}
          onChange={(size) => set("objectSize", size)}
        />
      </SegRow>
    );
  return (
    <SegRow {...seg}>
      {limited ? <ParentSize size={parent} /> : <p className="sub">{t("det.sub.sizeFree")}</p>}
      <Help>{t("det.sub.sizeDetHelp")}</Help>
      {limited && (
        <div className="dw-row">
          <Button small onClick={onSize}>
            {t("det.sub.sizeGo")}
          </Button>
        </div>
      )}
    </SegRow>
  );
}
/** Размер детектора — только видно. */
function ParentSize({ size }: { size: Size }) {
  const t = useT();
  return (["min", "max"] as const).map((part) => {
    const [w, h] = size[part];
    const free = part === "min" ? !w && !h : w === 1 && h === 1;
    return (
      <div className="dw-sz-r" key={part}>
        <span>{t(`det.size.${part}`)}</span>
        <b>{free ? t("det.noLimit") : `${percent(w)} × ${percent(h)} %`}</b>
      </div>
    );
  });
}

export function More({ sub: { values, set, open } }: { sub: Sub }) {
  const t = useT();
  const speed = { min: 0, max: 500, ...(values["speed"] as object | undefined) };
  const offset = { x: 15, y: 10, ...(values["offset"] as object | undefined) };
  const saved = values["group"] as { count?: number; waitSec?: number } | null | undefined;
  const group = { count: 2, waitSec: 2, ...saved };
  const axisInput = (axis: "x" | "y") => (
    <NumberInput
      label={t("det.sub.offsetAxis", { axis: axis.toUpperCase() })}
      min={1}
      max={40}
      disabled={!open("offset")}
      value={offset[axis]}
      onChange={(n) => set("offset", { ...offset, [axis]: n })}
    />
  );
  return (
    <details className="dw-adv">
      <summary>{t("det.sub.more")}</summary>
      <div className="dw-adv-b">
        <div className="dw-f dw-num">
          <label>{t("det.sub.speed")}</label>
          <span className="dw-in">
            <span>{t("det.sub.from")}</span>
            <NumberInput
              label={t("det.sub.speedMin")}
              min={0}
              max={500}
              disabled={!open("speed")}
              value={speed.min}
              onChange={(n = 0) => set("speed", { min: n, max: Math.max(n, speed.max) })}
            />
            <span>{t("det.sub.to")}</span>
            <NumberInput
              label={t("det.sub.speedMax")}
              min={0}
              max={500}
              disabled={!open("speed")}
              value={speed.max}
              onChange={(n = 500) => set("speed", { min: Math.min(n, speed.min), max: n })}
            />
          </span>
          <Help>{t("det.sub.speedHelp")}</Help>
        </div>
        <div className="dw-f dw-num">
          <label>{t("det.sub.offset")}</label>
          <span className="dw-in">
            {axisInput("x")}
            <span>×</span>
            {axisInput("y")}
            <span>{t("det.sub.ofBox")}</span>
          </span>
          <Help>{t("det.sub.offsetHelp")}</Help>
        </div>
        <SwitchRow
          apart
          label={t("det.sub.group")}
          on={!!saved}
          disabled={!open("group")}
          onChange={(v) => set("group", v ? group : undefined)}
        />
        {saved && (
          <>
            <NumberRow
              label={t("det.sub.groupCount")}
              min={1}
              max={100}
              disabled={!open("group")}
              value={group.count}
              onChange={(n) => set("group", { ...group, count: n })}
            />
            <NumberRow
              label={t("det.sub.groupWait")}
              help={t("det.sub.groupHelp")}
              unit={t("det.sec")}
              min={0}
              max={86_400}
              disabled={!open("group")}
              value={group.waitSec}
              onChange={(n) => set("group", { ...group, waitSec: n })}
            />
          </>
        )}
      </div>
    </details>
  );
}
