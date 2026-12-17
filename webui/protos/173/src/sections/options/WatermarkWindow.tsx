import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useDeferredValue, useState, type SyntheticEvent } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useText } from "../../core/i18n/useText";
import { denialOf } from "../../core/kinds/rights";
import { meQuery } from "../../core/kinds/queries";
import { useSystem } from "../../core/kinds/SystemProvider";
import { findUnits } from "../../core/units/lists";
import { LiveVideo } from "../../form/frame/LiveVideo";
import { Button } from "../../ui/Button";
import { Combo } from "../../ui/Combo";
import { Dialog } from "../../ui/Dialog";
import { SETTINGS } from "./settings";
import { isOffline, usePolicy, useSave, useShownDomains } from "./useSettings";
import { useSettingText } from "./useSettingText";
import { same, valueOf } from "./values";
import { WatermarkOverlay } from "./WatermarkOverlay";
import { presetsOf } from "./watermark";
import "./wm.css";

/** Ширина потока, пока камера её не назвала: 1080p */
const NATIVE_WIDTH = 1920;
const NATIVE_HEIGHT = 1080;
const CAMERAS = 51;

/** Окно «Предпросмотр…»: живое видео с логином вошедшего и пять видов знака. Запись — только кнопкой «Выбрать этот вид». */
export function WatermarkWindow({ onClose }: { onClose: () => void }) {
  const t = useT();
  const text = useText();
  const textOf = useSettingText();
  const { can } = useSystem();
  const setting = SETTINGS.find((s) => s.id === "sec.watermark");
  const policy = usePolicy();
  const domains = useShownDomains();
  const save = useSave("sec.watermark");
  const login = useQuery(meQuery).data?.login ?? "";
  const online = domains.filter((d) => !isOffline(d));
  const read = (d: Unit) => (setting ? valueOf(setting, d, policy) : undefined);
  const first = online[0];
  const differs = online.some((d) => !same(read(d), first && read(first)));
  const [picked, setPicked] = useState(first?.uid ?? "");
  // Разные виды у доменов — пишем в один, выбранный; одинаковые — во все, как у самой опции
  const targets = differs ? online.filter((d) => d.uid === picked || (!picked && d === first)) : online;
  const target = targets[0];
  const presets = presetsOf(target);
  const current = (target && read(target)) ?? setting?.initial;
  const [view, setView] = useState(typeof current === "string" ? current : "");
  const preset = presets.find((p) => p.id === view) ?? presets[0];

  const [typed, setTyped] = useState("");
  const q = useDeferredValue(typed.trim());
  const found = useQuery({
    queryKey: ["watermark", "cameras", q],
    placeholderData: keepPreviousData,
    staleTime: 10_000,
    queryFn: ({ signal }) => findUnits({ implements: "vms.camera/1", ...(q && { q }) }, CAMERAS, signal),
  });
  const [chosen, setChosen] = useState<Unit | null>(null);
  const list = found.data?.slice(0, CAMERAS - 1) ?? [];
  const camera = chosen ?? list[0];
  const options = [...(chosen && !list.some((u) => u.uid === chosen.uid) ? [chosen] : []), ...list].map((u) => ({
    value: u.uid,
    label: u.name,
  }));

  const [frame, setFrame] = useState({ w: 0, h: 0 });
  const [native, setNative] = useState(NATIVE_WIDTH);
  // Размер потока говорит сам элемент video; событие не всплывает, поэтому слушаем на пути вниз (Capture)
  const sized = ({ target: video }: SyntheticEvent) => {
    if (video instanceof HTMLVideoElement && video.videoWidth) setNative(video.videoWidth);
  };

  const closed = !can("patchUnit") || (!!target && !!denialOf(target, "edit"));
  const same_ = same(current, view);
  const off = closed ? t("wm.noRights") : same_ ? t("wm.nothing") : undefined;
  const where = !target
    ? ""
    : targets.length === 1
      ? t("opt.quoted", { x: target.name })
      : t("opt.domainCount", { n: targets.length });
  const choose = () => {
    if (!setting || !preset || off) return;
    save({
      setting,
      values: targets.map((d) => [d, preset.id] as const),
      done: `${t(setting.label)}: ${textOf(setting, preset.id)} — ${where}`,
    });
    onClose();
  };
  const noCameras = !camera && !found.isFetching && !q;
  return (
    <Dialog
      title={t("wm.title")}
      wide
      className="wm-win"
      onClose={onClose}
      foot={
        <>
          <Button onClick={onClose}>{t("common.cancel")}</Button>
          <Button primary disabled={!!off} onClick={choose} {...(off && { "data-tip": off })}>
            {t("wm.pick")}
          </Button>
        </>
      }
    >
      <div className="wm-body">
        <div className="wm-left">
          <label className="sub" htmlFor="wm-camera">
            {t("wm.camera")}
          </label>
          <Combo
            id="wm-camera"
            value={camera?.uid ?? ""}
            options={options}
            placeholder={t("wm.camera.empty")}
            none={t("common.nothing")}
            onType={setTyped}
            onChange={(uid) => {
              setChosen(list.find((u) => u.uid === uid) ?? chosen);
            }}
          />
          <div
            className="vid live-frame wm-frame"
            ref={(el) => {
              if (!el) return;
              const { width: w, height: h } = el.getBoundingClientRect();
              if (Math.round(w) !== Math.round(frame.w) || Math.round(h) !== Math.round(frame.h)) setFrame({ w, h });
            }}
            onLoadedMetadataCapture={sized}
          >
            {noCameras ? (
              <span className="wm-empty">{t("wm.noCameras")}</span>
            ) : !can("startUnitLive") ? (
              <span className="wm-empty">{t("wm.noAccess")}</span>
            ) : (
              camera && <LiveVideo key={camera.uid} camera={camera} />
            )}
            {preset && frame.w > 0 && (
              <WatermarkOverlay
                preset={preset}
                login={login}
                frame={{ w: frame.w, h: frame.h || (frame.w * NATIVE_HEIGHT) / NATIVE_WIDTH }}
                nativeWidth={native}
              />
            )}
          </div>
          {differs && (
            <label className="sub">
              {t("wm.target.pick")}{" "}
              <select
                value={target?.uid ?? ""}
                onChange={(e) => {
                  const d = online.find((x) => x.uid === e.target.value);
                  setPicked(e.target.value);
                  const now = d && read(d);
                  if (typeof now === "string") setView(now);
                }}
              >
                {online.map((d) => (
                  <option key={d.uid} value={d.uid}>
                    {d.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <p className="sub">
            {differs
              ? t("wm.target.differ")
              : targets.length === 1 && target
                ? t("wm.target.one", { name: target.name })
                : t("wm.target.all", { n: targets.length })}
          </p>
        </div>
        <div className="wm-list" role="radiogroup" aria-label={t("wm.styles")}>
          {presets.map((p) => (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={p.id === view}
              className="wm-opt"
              onClick={() => {
                setView(p.id);
              }}
            >
              <b>{text(p.label)}</b>
              <span className="sub">
                {t("wm.params", {
                  opacity: Math.round(p.opacity * 100),
                  height: p.textHeightPx,
                })}
              </span>
              {p.id === current && <span className="wm-now">{t("wm.current")}</span>}
            </button>
          ))}
        </div>
      </div>
    </Dialog>
  );
}
