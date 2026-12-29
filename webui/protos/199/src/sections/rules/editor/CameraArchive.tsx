import type { ReactNode } from "react";
import { useT } from "../../../core/i18n/I18n";
import { useNames } from "../../../form/RefField";
import { sharedArchives } from "../archives";
import { Choice, type Option } from "./Choice";
import { UnitDown } from "./UnitPick";
import { useCameras } from "./useCameras";

interface Props {
  label: string;
  id?: string | undefined;
  /** Подпись стоит перед списком, а не в нём */
  titled?: boolean | undefined;
  /** Камеры шага; пусто — заранее не известны */
  cameras: readonly string[];
  /** Объект события другого вида — камера не известна: у вложения это камера датчика */
  strict?: boolean;
  value: string;
  /** Что будет, если ничего не выбрать */
  empty: string;
  /** Выбранного архива больше нет */
  gone: boolean;
  /** Архив, который снял выбор другой камеры */
  lost: string;
  /** Сказать, что с архивом нет связи */
  watched?: boolean;
  /** Поле стоит строкой: подпись слева, слова под полем */
  row?: boolean;
  /** Чем выбирают, пока камеры не известны; нечем — виден только выбранный архив */
  children?: ReactNode;
  onChange: (uid: string | undefined) => void;
}
/** Архив камеры: только те, куда она пишет; камер несколько — куда пишут все (пункт F277). */
export function CameraArchive(props: Props) {
  const {
    label,
    id,
    titled,
    cameras,
    strict,
    value,
    empty,
    gone,
    lost,
    watched,
    row = false,
    children,
    onChange,
  } = props;
  const t = useT();
  const { list, reading } = useCameras(cameras, strict);
  const own = list && sharedArchives(list);
  // Уже выбранный виден и после смены камеры
  const listed = [...new Set([...(own ?? []), ...(value ? [value] : [])])];
  const names = useNames([...new Set([...listed, ...(lost ? [lost] : [])])]);
  const n = cameras.length;
  const note = () => {
    if (!value && lost) return t("rules.arch.lost", { n, name: names.get(lost) ?? "—" });
    if (!own || gone) return "";
    if (value) return own.includes(value) ? "" : t("rules.arch.alien", { n });
    return own.length ? "" : t("rules.arch.none", { n });
  };
  const said = note();
  const options = listed.map((x): Option => [x, x === value && gone ? t("rules.goneShort") : (names.get(x) ?? x)]);
  return (
    <>
      {own || reading || !children ? (
        <>
          <Choice
            label={label}
            id={id}
            value={value}
            bad={gone}
            titled={titled}
            options={[["", empty], ...options]}
            onChange={(v) => onChange(v || undefined)}
          />
          {watched && <UnitDown uid={gone ? "" : value} />}
        </>
      ) : (
        children
      )}
      {said && (
        <div className={row ? "sub st-warn" : "sub st-warn rl-cond-sub"} role="status">
          {said}
        </div>
      )}
    </>
  );
}
