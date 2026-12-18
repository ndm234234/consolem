import { useQuery } from "@tanstack/react-query";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useText } from "../../core/i18n/useText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import { unitsQuery } from "../../core/units/lists";
import "../../form/acs/acs.css";

/** Объекты СКУД, у которых эта камера в списке: «Объекты СКУД» на первой вкладке камеры. */
export function CameraAcs({ unit }: { unit: Unit }) {
  const t = useT();
  const text = useText();
  const { kinds } = useSystem();
  const go = useNav((s) => s.go);
  const read = useQuery(unitsQuery({ ref: unit.uid, implements: "vms.acs/1" }));
  if (read.error) return <p className="sub">{t("acs.cam.failed")}</p>;
  if (!read.data) return <p className="sub">{t("common.loading")}</p>;
  if (!read.data.length) return <p className="sub">{t("acs.cam.noAcs")}</p>;
  return (
    <ul className="acs-cam-acs">
      {read.data.map((u) => (
        <li key={u.uid}>
          <button
            type="button"
            className="lk"
            onClick={() => go({ app: "hw", node: u.uid, tab: "gen" }, { link: true })}
          >
            {u.name}
          </button>
          <span className="sub">{text(kinds.get(u.kind)?.label) || u.kind}</span>
          {isMain(u, unit.uid) && <span className="tag">{t("acs.cam.main")}</span>}
        </li>
      ))}
    </ul>
  );
}

const isMain = ({ properties }: Unit, camera: string) => {
  const list = properties["cameras"];
  return Array.isArray(list) && list[0] === camera;
};
