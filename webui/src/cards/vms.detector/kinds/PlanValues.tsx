import { useQuery } from "@tanstack/react-query";
import type { PlanValueProps } from "../../../core/kinds/card";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { childrenQuery, unitQuery } from "../../../core/units/queries";
import { streamsOf } from "../useDetector";
import { useCountries } from "./FaceFields";
import { useDevices } from "./Processor";
import { useFrameSize, winCount, winOf } from "./ScanWindow";

/** Камера детектора из кэша: окно её уже прочитало. */
function useCamera(unit: PlanValueProps["unit"]) {
  const id = unit.parentId ?? "";
  return useQuery({ ...unitQuery(id), enabled: id !== "" }).data ?? null;
}

/** «Страны номеров» в плане: названия, больше трёх — «и ещё N»; пусто — все страны. */
export function PlanCountries({ value }: PlanValueProps) {
  const t = useT();
  const all = useCountries();
  const codes = Array.isArray(value) ? value.map(String) : [];
  if (!codes.length) return t("det.plan.allCountries");
  const names = codes.map((c) => all.find(([code]) => code === c)?.[1] ?? c);
  return names.length > 3
    ? t("det.plan.andMore", { list: names.slice(0, 3).join(", "), n: names.length - 3 })
    : names.join(", ");
}

/** «Сканирующее окно» в плане: размер, окон на кадре потока детектора, шаг. */
export function PlanScan({ unit, value }: PlanValueProps) {
  const t = useT();
  const camera = useCamera(unit);
  const frame = useFrameSize(camera, unit.properties["stream"]);
  if (typeof value === "number") return t("det.plan.px", { n: value });
  const win = winOf(value);
  if (!win) return t("det.plan.scanOff");
  const n = winCount(win, frame);
  const size = [t("det.plan.scanSize", { w: win.width, h: win.height }), n !== null && t("det.plan.scanCount", { n })]
    .filter(Boolean)
    .join(", ");
  const sw = typeof win.stepWidth === "number" ? win.stepWidth : null;
  const sh = typeof win.stepHeight === "number" ? win.stepHeight : null;
  return sw !== null || sh !== null ? t("det.plan.scanStep", { size, w: sw ?? win.width, h: sh ?? win.height }) : size;
}

/** «Режим» в плане: имя устройства сервера. */
export function PlanProcessor({ unit, value }: PlanValueProps) {
  const camera = useCamera(unit);
  const { devices } = useDevices(unit, camera);
  const id = typeof value === "string" ? value : "";
  return devices.find((d) => d.id === id)?.name ?? (id || "—");
}

/** «Поток» в плане: имя потока камеры, как в списке на карточке; пусто — основной. */
export function PlanStream({ unit, value }: PlanValueProps) {
  const system = useSystem();
  const camera = unit.parentId ?? "";
  const parts = useQuery({ ...childrenQuery(camera), enabled: camera !== "" }).data ?? [];
  const streams = streamsOf(system, parts);
  const id = typeof value === "string" ? value : "";
  const stream = id ? streams.find((s) => s.id === id) : streams[0];
  return stream?.name ?? (id || "—");
}
