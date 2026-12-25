import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { unitQuery } from "../../core/units/queries";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { editUnit, useDrafts } from "../../core/draft/drafts";
import { useT } from "../../core/i18n/I18n";
import { canEditField } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import { Icon } from "../../ui/Icon";
import { toast } from "../../ui/toasts";
import { draftValues } from "../useUnitSchema";
import { edgeState, replicationOf, statusOf } from "./edge";
import { EdgeChip } from "./EdgeChip";
import { pullRule } from "./rulePlace";
import { useEdgeVolume } from "./useEdgeVolume";
import { useEdges } from "./useEdgeDevices";
import { usePullRules } from "./usePullRules";
import { useStorages } from "./useVolumes";
import { Card } from "../../ui/Card";

/** Встроенные хранилища устройств сервера: какие из них сервер забирает в это хранилище. */
export function EdgeList({ archive }: { archive: Unit }) {
  const t = useT();
  const { parentId: serverId } = archive;
  return (
    <Card title={t("edge.list")}>
      {serverId === null ? (
        <p className="sub">{t("edge.list.network")}</p>
      ) : (
        <OnServer archive={archive} serverId={serverId} />
      )}
    </Card>
  );
}

function OnServer({ archive, serverId }: { archive: Unit; serverId: string }) {
  const t = useT();
  const system = useSystem();
  const volume = useEdgeVolume();
  const go = useNav((s) => s.go);
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set());
  const domainId = archive.domainId ?? null;
  const { list, ready } = useEdges(domainId, serverId);
  const { archives } = useStorages(domainId);
  const drafts = useDrafts((s) => s.drafts);
  const rules = usePullRules(list);
  const server = useQuery(unitQuery(serverId)).data?.name;
  if (!ready || server === undefined) return <p className="sub">{t("common.loading")}</p>;
  const of = (edge: Unit) => replicationOf(draftValues(edge, drafts[edge.uid])["replication"]);
  const here = list.filter(({ edge }) => of(edge).all && of(edge).archiveId === archive.uid).length;
  const intro = <p className="sub">{t("edge.list.intro", { name: server, n: here, total: list.length })}</p>;
  if (!list.length)
    return (
      <>
        {intro}
        <p className="sub">{t("edge.list.none")}</p>
      </>
    );
  const picked = list.filter(({ edge }) => checked.has(edge.uid));
  const open = picked.filter(({ edge }) => canEditField(system, edge, "replication"));
  const toggle = (uids: string[], on: boolean) =>
    setChecked(new Set(on ? [...checked, ...uids] : [...checked].filter((uid) => !uids.includes(uid))));
  const setAll = (mode: string) => {
    for (const { edge } of open)
      editUnit(edge, ["properties", "replication"], {
        ...(draftValues(edge, drafts[edge.uid])["replication"] as object | undefined),
        mode,
        ...(mode === "all" && { archiveId: archive.uid }),
      });
    toast(
      t("edge.list.planned", {
        mode: t(mode === "all" ? "rec.edge.all" : "rec.edge.none").toLowerCase(),
        n: open.length,
      }),
    );
    setChecked(new Set());
  };
  return (
    <>
      {intro}
      <div className={picked.length ? "er-bulk on" : "er-bulk"}>
        <b className="er-bulk-n">
          {picked.length ? t("edge.list.checked", { n: picked.length }) : t("edge.list.nothing")}
        </b>
        <select
          aria-label={t("edge.constant")}
          value=""
          disabled={!open.length}
          onChange={(e) => setAll(e.target.value)}
        >
          <option value="">{t("edge.constant")}…</option>
          <option value="off">{t("rec.edge.none")}</option>
          <option value="all">{t("rec.edge.all")}</option>
        </select>
        <span className="sub er-ell">{t(picked.length ? "edge.list.willPut" : "edge.list.pickHint")}</span>
      </div>
      <table className="er-tbl">
        <colgroup>
          <col style={{ width: 44 }} />
          <col />
          <col style={{ width: 170 }} />
          <col style={{ width: 180 }} />
          <col style={{ width: 130 }} />
        </colgroup>
        <thead>
          <tr>
            <th className="er-x">
              <input
                type="checkbox"
                aria-label={t("edge.list.all")}
                checked={picked.length === list.length}
                onChange={(e) =>
                  toggle(
                    list.map((d) => d.edge.uid),
                    e.target.checked,
                  )
                }
              />
            </th>
            <th>{t("edge.device")}</th>
            <th>{t("rec.edge.replication")}</th>
            <th>{t("rec.edge.to")}</th>
            <th>{t("rec.edge.now")}</th>
          </tr>
        </thead>
        <tbody>
          {list.map((device) => {
            const { edge, owner, onRecorder, cameras } = device;
            const { all, archiveId } = of(edge);
            const byRules = rules.device(device).length;
            const on = checked.has(edge.uid);
            return (
              <tr key={edge.uid} className={on ? "er-row sel" : "er-row"}>
                <td className="er-x">
                  <input
                    type="checkbox"
                    aria-label={owner.name}
                    checked={on}
                    onChange={(e) => toggle([edge.uid], e.target.checked)}
                  />
                </td>
                <td>
                  <button
                    type="button"
                    className="er-dev er-go"
                    onClick={() => go({ app: "hw", node: edge.uid, tab: "rep" }, { link: true })}
                  >
                    <span className={onRecorder ? "ici ici-ipsrv" : "ici ici-camera"}>
                      <Icon name={onRecorder ? "hard-drive" : "cctv"} />
                    </span>
                    <span className="er-nm">
                      <b>{owner.name}</b>
                      <small>
                        {`${onRecorder ? t("edge.disk", { n: cameras.length }) : t("edge.card")} · ${volume(device)}`}
                      </small>
                    </span>
                  </button>
                </td>
                <td>{t(all ? "rec.edge.all" : byRules ? "rec.edge.byRules" : "rec.edge.none", { n: byRules })}</td>
                <td className="er-ell">
                  {!all
                    ? "—"
                    : archiveId === archive.uid
                      ? t("edge.here")
                      : archiveId
                        ? (archives.find((a) => a.uid === archiveId)?.name ?? "—")
                        : "—"}
                </td>
                <td>
                  <EdgeChip state={edgeState(statusOf(edge), byRules)} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="sub" style={{ marginBlockStart: 10 }}>
        {t("edge.list.hint")}
      </p>
      {system.can("listRules") && (
        <div className="nt er-rules-nt" style={{ marginBlockStart: 10 }}>
          {t("edge.rulesNote")}{" "}
          {system.can("createRule") && (
            <button type="button" className="lk lk-act" onClick={() => pullRule("rgap")}>
              {t("edge.newRule")}
            </button>
          )}
        </div>
      )}
    </>
  );
}
