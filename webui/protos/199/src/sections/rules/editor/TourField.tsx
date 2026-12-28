import { useT } from "../../../core/i18n/I18n";
import { useNav } from "../../../core/nav/nav";
import { useNames } from "../../../form/RefField";
import { sharedTours } from "../archives";
import { Choice, type Option } from "./Choice";
import { useCameras } from "./useCameras";

interface Props {
  label: string;
  /** Камеры шага; пусто — заранее не известны */
  cameras: readonly string[];
  /** Команда «остановить»: обход называть не обязательно */
  stop: boolean;
  value: string;
  onChange: (id: string) => void;
}
/** Обход из списка обходов камеры (пункт F276). */
export function TourField({ label, cameras, stop, value, onChange }: Props) {
  const t = useT();
  const go = useNav((s) => s.go);
  const { list, reading } = useCameras(cameras);
  const names = useNames(cameras.length === 1 ? [...cameras] : []);
  if (!list && !reading)
    return (
      <>
        <div className="rl-f">
          <input
            type="text"
            aria-label={label}
            placeholder={stop ? t("rules.tour.any") : ""}
            value={value}
            onChange={(e) => onChange(e.target.value)}
          />
        </div>
        <div className="sub">{t("rules.tour.code")}</div>
      </>
    );
  const tours = sharedTours(list ?? []);
  const alien = value !== "" && !tours.some((x) => x.id === value);
  const [only = ""] = cameras;
  const name = names.get(only);
  return (
    <>
      <Choice
        label={label}
        value={value}
        options={[
          ["", stop ? t("rules.tour.any") : t("rules.pick")],
          ...tours.map((x): Option => [x.id, x.name]),
          ...(alien ? [[value, value] as const] : []),
        ]}
        onChange={onChange}
      />
      {list && !tours.length && (cameras.length > 1 || name) && (
        <div className="sub">
          {cameras.length > 1 ? (
            t("rules.tour.noneShared")
          ) : (
            <>
              {t("rules.tour.none", { name: name ?? "" })}{" "}
              <button
                type="button"
                className="lk"
                onClick={() => go({ app: "hw", node: only, tab: "ptz" }, { link: true })}
              >
                {t("rules.tour.open")}
              </button>
            </>
          )}
        </div>
      )}
      {list && alien && (
        <div className="sub st-warn" role="status">
          {t("rules.tour.alien", { n: cameras.length })}
        </div>
      )}
    </>
  );
}
