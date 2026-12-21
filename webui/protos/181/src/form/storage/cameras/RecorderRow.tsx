import { useT } from "../../../core/i18n/I18n";
import { Icon } from "../../../ui/Icon";
import { kindIcon } from "../../../ui/kindIcon";
import type { CameraLine, Recorder } from "../archiveCameras";
import { UnitLink } from "../UnitLink";

interface Props {
  recorder: Recorder;
  /** Его камеры в отборе */
  lines: readonly CameraLine[];
  /** Столбцов после имени и записи */
  rest: number;
  checked: boolean;
  onCheck: (on: boolean) => void;
}
/** Шапка камер регистратора: галочка отмечает их все. */
export function RecorderRow({ recorder, lines, rest, checked, onCheck }: Props) {
  const t = useT();
  const icon = kindIcon("ipsrv");
  const n = lines.length;
  return (
    <tr className="lan-grp">
      <td className="lan-chk">
        <input
          type="checkbox"
          aria-label={t("acam.hub.check")}
          checked={checked}
          onChange={(e) => onCheck(e.target.checked)}
        />
      </td>
      <td>
        <span className="lan-grp-h">
          <span className="ici ici-ipsrv">{icon && <Icon name={icon} />}</span>
          <b>{recorder.name}</b>
        </span>
        <span className="lan-sub lan-grp-sub">{t("acam.hub.sub", { n })}</span>
      </td>
      <td>
        <span className="sub">{t("acam.hub.count", { n })}</span>
        {" · "}
        <UnitLink className="lk lk-act" uid={recorder.uid}>
          {t("acam.hub.card")}
        </UnitLink>
      </td>
      {Array.from({ length: rest }, (_, i) => (
        <td key={i} />
      ))}
      <td className="lan-act" />
    </tr>
  );
}
