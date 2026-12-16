import { useSystem } from "../../core/kinds/SystemProvider";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { findUnits } from "../../core/units/lists";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useDomainChoice } from "../../core/domain/domain";
import { useT } from "../../core/i18n/I18n";
import { useNav } from "../../core/nav/nav";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { Popover } from "../../ui/Popover";
import { toast } from "../../ui/toasts";
import { useNames } from "../RefField";
import { Card, Errors } from "./fields";
import { FolderCameras } from "./FolderCameras";
import { PopoverFoot } from "./PopoverFoot";
import { useSettled, type Ordering } from "./useOrder";

/** Камеры заказа. У живого кадра камера одна — та, из которой открыли экспорт. */
export function Cameras({ ordering }: { ordering: Ordering }) {
  const t = useT();
  const go = useNav((s) => s.go);
  const { order, set, units, detectors, grant, errorsAt, reference } = ordering;
  const { cameras, live, detectorIds } = order;
  const nameOf = (uid: string) => units.find((u) => u.uid === uid)?.name ?? uid;
  const { feature } = useSystem();
  const max = feature("exportMultiCamera") ? reference.limits.maxCameras : 1;
  const remove = (uid: string) => {
    const own = detectors?.find((d) => d.camera === uid)?.items.map((d) => d.uid) ?? [];
    set({
      cameras: cameras.filter((c) => c.uid !== uid),
      detectorIds: detectorIds.filter((id) => !own.includes(id)),
    });
  };
  const addAll = (uids: string[]) => {
    const more = uids.filter((uid) => !cameras.some((c) => c.uid === uid)).map((uid) => ({ uid }));
    if (cameras.length + more.length > max) toast(t("exp.atMost", { n: max }));
    set({ cameras: [...cameras, ...more].slice(0, Math.max(max, cameras.length)) });
  };
  const toggle = (uid: string, on: boolean) => {
    if (on) addAll([uid]);
    else remove(uid);
  };
  return (
    <Card
      title={
        live ? t("exp.camera") : [t("exp.cameras"), cameras.length > 1 && cameras.length].filter(Boolean).join(" · ")
      }
      {...(cameras.length > 1 && { note: t("exp.upTo", { x: max }) })}
    >
      {cameras.map(({ uid }, i) => {
        const right = grant?.devices.find((d) => d.uid === uid);
        const denied = right && !(live ? right.live : right.archive);
        return (
          <div key={uid}>
            <div className="exp-cam">
              <span className="ici">
                <Icon name="cctv" />
              </span>
              <button
                type="button"
                className="lk exp-cam-name"
                onClick={() => {
                  go({ app: "hw", node: uid, tab: "gen" }, { link: true });
                }}
              >
                {nameOf(uid)}
              </button>
              {denied && <span className="pf-st bad">{t(live ? "exp.noLive" : "exp.noRight")}</span>}
              {!live && (
                <Button small aria-label={`${t("exp.remove")} ${nameOf(uid)}`} onClick={() => remove(uid)}>
                  <Icon name="x" />
                </Button>
              )}
            </div>
            <Errors ordering={ordering} list={errorsAt(`/cameras/${String(i)}`)} />
          </div>
        );
      })}
      {live ? (
        <p className="sub">{t("exp.liveNote")}</p>
      ) : (
        (max > 1 || !cameras.length) && (
          <div className="exp-anchor">
            <Popover
              className="exp-pop"
              gap={4}
              still
              button={
                <button type="button" className="btn s">
                  <Icon name="plus" />
                  {t("exp.addCameras")}
                </button>
              }
            >
              <Picker chosen={cameras.map((c) => c.uid)} onToggle={toggle} />
              <PopoverFoot>
                <FolderCameras onAdd={addAll} />
              </PopoverFoot>
            </Popover>
          </div>
        )
      )}
      <Errors ordering={ordering} list={errorsAt("/cameras", true)} />
    </Card>
  );
}

const serverOf = ({ properties }: Unit) => {
  const id = properties["serverId"];
  return typeof id === "string" ? [id] : [""];
};
const foldersOf = ({ folders = [] }: Unit) => (folders.length ? folders : [""]);

/** Столько камер показывает список */
const SHOWN = 200;
/** Поиск и список по серверам или папкам. */
function Picker({ chosen, onToggle }: { chosen: string[]; onToggle: (uid: string, on: boolean) => void }) {
  const t = useT();
  const domainId = useDomainChoice();
  const [typed, setTyped] = useState("");
  const q = useSettled(typed.trim());
  const [by, setBy] = useState<"servers" | "folders">("servers");
  const { data } = useQuery({
    queryKey: ["export", "pick", q, domainId],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      findUnits({ implements: "vms.camera/1", ...(q && { q }), ...(domainId && { domainId }) }, SHOWN + 1, signal),
  });
  const groups = new Map<string, Unit[]>();
  for (const unit of data?.slice(0, SHOWN) ?? [])
    for (const id of by === "servers" ? serverOf(unit) : foldersOf(unit))
      groups.set(id, [...(groups.get(id) ?? []), unit]);
  const names = useNames([...groups.keys()].filter(Boolean));
  return (
    <>
      <div className="exp-pop-top">
        <input
          type="search"
          placeholder={t("exp.findCamera")}
          aria-label={t("exp.findCamera")}
          value={typed}
          onChange={(e) => {
            setTyped(e.target.value);
          }}
        />
      </div>
      <div className="tabs exp-pop-tabs" role="tablist">
        {(["servers", "folders"] as const).map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            className={id === by ? "tab on" : "tab"}
            aria-selected={id === by}
            onClick={() => {
              setBy(id);
            }}
          >
            {t(`exp.by.${id}`)}
          </button>
        ))}
      </div>
      <div className="exp-pop-list">
        {[...groups].map(([id, rows]) => (
          <div key={id}>
            <div className="exp-tg">
              <span className="ici">
                <Icon name={by === "servers" ? "server" : "folder"} />
              </span>
              {id ? (names.get(id) ?? "…") : t(`exp.no.${by}`)}
              <span className="sub">{rows.length}</span>
            </div>
            {rows.map((unit) => (
              <label key={unit.uid} className="exp-ti">
                <input
                  type="checkbox"
                  checked={chosen.includes(unit.uid)}
                  onChange={(e) => {
                    onToggle(unit.uid, e.target.checked);
                  }}
                />
                <span className="ici">
                  <Icon name="cctv" />
                </span>
                {unit.name}
              </label>
            ))}
          </div>
        ))}
        {(data?.length ?? 0) > SHOWN && (
          <p className="sub" style={{ padding: 12 }}>
            {t("list.notAll")}
          </p>
        )}
        {!groups.size && (
          <p className="sub" style={{ padding: 12 }}>
            {t(data ? "common.nothing" : "common.loading")}
          </p>
        )}
      </div>
    </>
  );
}
