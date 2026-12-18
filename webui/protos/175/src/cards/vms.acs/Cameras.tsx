import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { shown } from "../../core/draft/draft";
import { editUnit, useDrafts } from "../../core/draft/drafts";
import { useT } from "../../core/i18n/I18n";
import { useDenialText } from "../../core/kinds/useDenialText";
import { isWritable } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import { unitQuery } from "../../core/units/queries";
import { LiveVideo } from "../../form/frame/LiveVideo";
import { useNames } from "../../form/RefField";
import { asFields } from "../../form/schema";
import { CameraPicker } from "../../form/service/CameraPicker";
import { rightDenial } from "../../form/service/acsScope";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import "../../form/acs/acs.css";
import { Icon } from "../../ui/Icon";

const PATH = ["properties", "cameras"];
const uids = (x: unknown): string[] => (Array.isArray(x) ? x.filter((v): v is string => typeof v === "string") : []);

/** Камеры объекта СКУД: первая — главная, её видео стоит рядом. */
export function Cameras({ unit }: { unit: Unit }) {
  const t = useT();
  const denialText = useDenialText();
  const { kinds, can } = useSystem();
  const go = useNav((s) => s.go);
  const [adding, setAdding] = useState(false);
  const list = uids(useDrafts((s) => shown(unit, s.drafts[unit.uid], PATH)));
  const names = useNames(list);
  const [main] = list;
  const camera = useQuery({ ...unitQuery(main ?? ""), enabled: main !== undefined }).data;
  const max = asFields(kinds.get(unit.kind)?.schema).properties?.["cameras"]?.maxItems;
  // Чего система не объявила, того нет на экране
  if (max === undefined) return null;
  const locked = !can("patchUnit") || rightDenial(unit) !== undefined || !isWritable(unit, "cameras");
  const put = (next: string[]) => editUnit(unit, PATH, next);
  const denial = rightDenial(unit);
  const why = !locked ? "" : denial ? denialText(denial) : t("acs.cam.locked");
  const reason = (extra: string) => why || extra;
  return (
    <Card title={t("acs.cam.title")}>
      {list.length === 0 ? (
        <p className="sub">{t("acs.cam.none")}</p>
      ) : (
        <ol className="acs-cams">
          {list.map((uid, i) => (
            <li key={uid}>
              <button
                type="button"
                className="lk"
                onClick={() => go({ app: "hw", node: uid, tab: "gen" }, { link: true })}
              >
                {names.get(uid) ?? uid}
              </button>
              {i === 0 ? (
                <span className="sub">{t("acs.cam.main")}</span>
              ) : (
                <Button
                  small
                  disabled={locked}
                  {...(why && { "data-tip": why })}
                  onClick={() => put([uid, ...list.filter((x) => x !== uid)])}
                >
                  {t("acs.cam.makeMain")}
                </Button>
              )}
              <Button
                small
                className="btn-icon"
                disabled={locked}
                aria-label={t("acs.cam.remove", { name: names.get(uid) ?? uid })}
                data-tip={why || t("acs.cam.remove", { name: names.get(uid) ?? uid })}
                onClick={() => put(list.filter((x) => x !== uid))}
              >
                <Icon name="x" />
              </Button>
            </li>
          ))}
        </ol>
      )}
      <div className="acs-cams-act">
        <Button
          small
          disabled={locked || list.length >= max}
          {...((locked || list.length >= max) && {
            "data-tip": reason(t("acs.cam.full", { max })),
          })}
          onClick={() => setAdding(true)}
        >
          {t("acs.cam.add")}
        </Button>
        <span className="sub">{t("acs.cam.limit", { n: list.length, max })}</span>
      </div>
      {main !== undefined && (
        <div className="vid live-frame acs-vid">
          <LiveVideo key={main} camera={camera ?? { uid: main }} said />
        </div>
      )}
      {adding && (
        <CameraPicker
          domainId={unit.domainId ?? null}
          title={t("acs.cam.addTitle")}
          max={max - list.length}
          skip={list}
          action={(n) => t("acs.cam.addN", { n })}
          onClose={() => setAdding(false)}
          onPick={(picked) => {
            put([...list, ...picked]);
            setAdding(false);
          }}
        />
      )}
    </Card>
  );
}
