import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { isRecord } from "../../../core/draft/draft";
import { useT } from "../../../core/i18n/I18n";
import { isOf } from "../../../core/kinds/abilities";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { childrenQuery, unitQuery } from "../../../core/units/queries";
import { Help, Section, SwitchRow } from "../../../form/detectors/rows";
import { Button } from "../../../ui/Button";
import { useFieldError, type Kind } from "./useKind";

export interface Win {
  width: number;
  height: number;
  /** null — шага нет: сервер сливает объекты, поле уходит как null */
  stepWidth?: number | null;
  stepHeight?: number | null;
}
export interface FrameSize {
  w: number;
  h: number;
  name: string;
}
/** Окна по столбцам и строкам: «4 окна» — 2 × 2. */
const PRESETS = [
  [4, 2, 2],
  [6, 3, 2],
  [8, 4, 2],
] as const;

export const winOf = (v: unknown): Win | null =>
  isRecord(v) && typeof v["width"] === "number" && typeof v["height"] === "number" ? (v as unknown as Win) : null;

/** Сколько окон ляжет на кадр. */
export function winCount(win: Win | null, frame: FrameSize | null): number | null {
  if (!win || !frame || !(win.width > 0) || !(win.height > 0)) return null;
  const nx = win.width >= frame.w ? 1 : Math.ceil((frame.w - win.width) / (win.stepWidth ?? win.width)) + 1;
  const ny = win.height >= frame.h ? 1 : Math.ceil((frame.h - win.height) / (win.stepHeight ?? win.height)) + 1;
  return nx * ny;
}

/** Шаг больше окна — сервер откажет (stepAboveWindow): ключ ошибки по полю. */
export function winErrors(win: Win | null) {
  const out: { stepWidth?: "det.k.scan.stepWidthBad"; stepHeight?: "det.k.scan.stepHeightBad" } = {};
  if (typeof win?.stepWidth === "number" && win.stepWidth > win.width) out.stepWidth = "det.k.scan.stepWidthBad";
  if (typeof win?.stepHeight === "number" && win.stepHeight > win.height) out.stepHeight = "det.k.scan.stepHeightBad";
  return out;
}

/** Кадр потока детектора: ширина и высота из объекта потока камеры. */
export function useFrameSize(camera: Unit | null, stream: unknown): FrameSize | null {
  const system = useSystem();
  const parts = useQuery({ ...childrenQuery(camera?.uid ?? ""), enabled: camera !== null }).data ?? [];
  return frameOf(
    parts.filter((u) => isOf(system, u.kind, "vms.stream/1")),
    stream,
  );
}
/** Кадр ещё читают: камеру детектора или её потоки. */
function useFrameReading({ parentId }: Unit, camera: Unit | null): boolean {
  const parent = useQuery({ ...unitQuery(parentId ?? ""), enabled: !!parentId });
  const parts = useQuery({ ...childrenQuery(camera?.uid ?? ""), enabled: camera !== null });
  return parent.isLoading || parts.isLoading;
}
/** Кадр выбранного потока; не выбран — основного. */
export function frameOf(streams: readonly Unit[], stream: unknown): FrameSize | null {
  const s =
    streams.find((u) => u.properties["streamId"] === stream) ??
    streams.find((u) => u.properties["streamId"] === "main") ??
    streams[0];
  const { width: w, height: h } = s?.properties ?? {};
  return s && typeof w === "number" && typeof h === "number" ? { w, h, name: s.name } : null;
}

/** Сканирующее окно (пробел F205): размер, шаг, число окон на кадре. */
export function ScanWindow({ kind, unit, camera }: { kind: Kind; unit: Unit; camera: Unit | null }) {
  const t = useT();
  const reading = useFrameReading(unit, camera);
  const frame = useFrameSize(camera, kind.get("stream"));
  const p = kind.prop("scanWindow");
  const win = winOf(kind.get("scanWindow"));
  const wrong = Object.values(winErrors(p ? win : null))[0];
  useFieldError(kind.uid, "scanWindow", wrong ? t(wrong) : null);
  if (!p) return null;
  const lim = (k: keyof Win) => [p.properties?.[k]?.minimum ?? 1, p.properties?.[k]?.maximum ?? 10000] as const;
  // Пустой шаг, которого нет и на сервере, не уходит вовсе: как в старой, null — только снять заданный шаг
  const put = (next: Win | null) => {
    const was = winOf(kind.saved("scanWindow"));
    const drop = (k: "stepWidth" | "stepHeight") => next?.[k] === null && typeof was?.[k] !== "number";
    const out =
      next &&
      Object.fromEntries(Object.entries(next).filter(([k]) => !(k === "stepWidth" || k === "stepHeight") || !drop(k)));
    kind.set("scanWindow", out ?? undefined);
  };
  const errors = winErrors(win);
  const n = winCount(win, frame);
  return (
    <Section title={t("det.k.scan")}>
      <SwitchRow
        label={t("det.k.scan.on")}
        on={win !== null}
        help={t("det.k.scan.help")}
        // Первое окно — половина кадра: без размера кадра его не поставить
        disabled={!kind.open("scanWindow") || (win === null && reading)}
        onChange={(on) =>
          put(
            on
              ? frame
                ? { width: Math.ceil(frame.w / 2), height: Math.ceil(frame.h / 2) }
                : { width: 640, height: 640 }
              : null,
          )
        }
      />
      {win && (
        <>
          <div className="dfx-wp">
            <b>{t("det.k.scan.size")}</b>
            <WinInput
              label={t("det.k.scan.width")}
              value={win.width}
              lim={lim("width")}
              disabled={!kind.open("scanWindow")}
              onChange={(v) => v !== undefined && put({ ...win, width: v })}
            />
            <WinInput
              label={t("det.k.scan.height")}
              value={win.height}
              lim={lim("height")}
              disabled={!kind.open("scanWindow")}
              onChange={(v) => v !== undefined && put({ ...win, height: v })}
            />
          </div>
          <div className="dfx-wp">
            <b>{t("det.k.scan.step")}</b>
            {(["stepWidth", "stepHeight"] as const).map((k) => {
              const error = errors[k];
              return (
                <WinInput
                  key={k}
                  label={t(k === "stepWidth" ? "det.k.scan.byWidth" : "det.k.scan.byHeight")}
                  value={win[k] ?? undefined}
                  placeholder={String(k === "stepWidth" ? win.width : win.height)}
                  lim={lim(k)}
                  error={error && t(error)}
                  disabled={!kind.open("scanWindow")}
                  onChange={(v) => put({ ...win, [k]: v ?? null })}
                />
              );
            })}
          </div>
          <Help>{t("det.k.scan.stepHelp")}</Help>
          {frame ? (
            <>
              <p className="dfx-cnt">
                {t("det.k.scan.count")}: <b>{n ?? "—"}</b>{" "}
                <span className="sub">{t("det.k.scan.stream", { name: frame.name, w: frame.w, h: frame.h })}</span>
              </p>
              {n !== null && (n < 4 || n > 8) && (
                <div className="nt dfx-wn" role="status">
                  {t(n < 4 ? "det.k.scan.few" : "det.k.scan.many")}
                </div>
              )}
              <div className="dw-row dfx-pre">
                <span className="sub">{t("det.k.scan.pick")}:</span>
                {PRESETS.map(([k, nx, ny]) => (
                  <Button
                    key={k}
                    small
                    disabled={!kind.open("scanWindow")}
                    onClick={() => put({ width: Math.ceil(frame.w / nx), height: Math.ceil(frame.h / ny) })}
                  >
                    {t("det.k.scan.preset", { n: k })}
                  </Button>
                ))}
              </div>
            </>
          ) : (
            <p className="sub">{t("det.k.scan.noFrame")}</p>
          )}
        </>
      )}
    </Section>
  );
}

interface WinInputProps {
  label: string;
  value: number | undefined;
  placeholder?: string;
  lim: readonly [number, number];
  error?: string | undefined;
  disabled: boolean;
  onChange: (v: number | undefined) => void;
}
/** Число окна в пикселях: вне пределов не берём; пустое — только у шага. */
function WinInput({ label, value, placeholder, lim: [lo, hi], error, disabled, onChange }: WinInputProps) {
  const t = useT();
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <label className="dfx-wl">
      <span>{label}</span>
      <span className="dw-in">
        <input
          type="number"
          min={lo}
          max={hi}
          step={1}
          aria-label={label}
          placeholder={placeholder}
          aria-invalid={error ? true : undefined}
          className={error ? "dfx-bad" : undefined}
          disabled={disabled}
          value={typed ?? value ?? ""}
          onChange={(e) => {
            const text = e.target.value;
            setTyped(text);
            if (text === "") {
              if (placeholder !== undefined) onChange(undefined);
              return;
            }
            const n = Math.round(Number(text));
            if (Number.isFinite(n) && n >= lo && n <= hi) onChange(n);
          }}
          onBlur={() => setTyped(null)}
        />
        <span>{t("det.k.unit.px")}</span>
      </span>
      {error && (
        <small className="dfx-err" role="alert">
          {error}
        </small>
      )}
    </label>
  );
}
