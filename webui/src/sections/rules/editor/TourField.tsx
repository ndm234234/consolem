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
  /** Обход называть не обязательно: останавливают любой */
  any: boolean;
  value: string;
  /** Имя обхода, который снял выбор другой камеры */
  lost: string;
  onChange: (id: string) => void;
}
/** Обход из списка обходов камеры (пункт F276). */
export function TourField({ label, cameras, any, value, lost, onChange }: Props) {
  const t = useT();
  const go = useNav((s) => s.go);
  const { list, reading } = useCameras(cameras);
  const names = useNames(cameras.length === 1 ? [...cameras] : []);
  const note = !value && lost && (
    <div className="sub st-warn" role="status">
      {t("rules.tour.lost", { name: lost })}
    </div>
  );
  if (!list && !reading)
    return (
      <>
        <div className="rl-f">
          <input
            type="text"
            aria-label={label}
            placeholder={any ? t("rules.tour.any") : ""}
            value={value}
            onChange={(e) => onChange(e.target.value)}
          />
        </div>
        <div className="sub">{t(cameras.length ? "rules.tour.unread" : "rules.tour.code")}</div>
        {note}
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
          ["", any ? t("rules.tour.any") : t("rules.pick")],
          ...tours.map((x): Option => [x.id, x.name]),
          ...(alien ? [[value, value] as const] : []),
        ]}
        onChange={onChange}
      />
      {note}
      {list && !tours.length && (cameras.length > 1 || name) && (
        <div className="sub">
          {cameras.length > 1 ? (
            t("rules.tour.noneShared")
          ) : (
            <>
              {t(any ? "rules.tour.noneStop" : "rules.tour.none", { name: name ?? "" })}{" "}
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
