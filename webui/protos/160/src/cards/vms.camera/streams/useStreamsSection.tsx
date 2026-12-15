import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { shown } from "../../../core/draft/draft";
import { useDrafts } from "../../../core/draft/drafts";
import { setOwnSteps, useOwnSteps } from "../../../core/draft/ownStep";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { childrenKey } from "../../../core/units/queries";
import { useNav } from "../../../core/nav/nav";
import { AddDialog, kindsUnder } from "../../../form/AddDialog";
import { useBlockChanged } from "../../../core/draft/blocks";
import type { EditSection } from "../../../form/EditSections";
import { Button } from "../../../ui/Button";
import { Confirm } from "../../../ui/Confirm";
import { Icon } from "../../../ui/Icon";
import { toast } from "../../../ui/toasts";
import { useSendMode } from "../sendMode";
import { StreamColumn } from "./StreamColumn";

const REMOVE = "deleteStream";
/** Раздел «Параметры потоков»: поток — свой объект и свой черновик, а «Добавить в план» на всех одно. */
export function useStreamsSection(camera: Unit, all: Unit[]): EditSection {
  const t = useT();
  const leaving = useOwnSteps(camera.uid, REMOVE);
  const streams = all.filter((s) => !leaving.some((x) => x.item.uid === s.uid));
  const { can } = useSystem();
  const { on: send, rtsp } = useSendMode(camera);
  const editing = can("patchUnit") && streams.length > 0;
  return {
    id: "streams",
    title: t("cam.streams"),
    sum: String(streams.length),
    mark: (
      <>
        <span className="sub" style={{ fontWeight: 400 }}>
          {streams.length}
        </span>
        {!send && (
          <span className="cs-lock" title={t("cam.streams.locked")}>
            <Icon name="lock" size={13} />
          </span>
        )}
      </>
    ),
    body: <Streams camera={camera} streams={streams} editing={editing} send={send} rtsp={rtsp} />,
  };
}

interface Props {
  camera: Unit;
  streams: Unit[];
  editing: boolean;
  send: boolean;
  rtsp: boolean;
}
function Streams({ camera, streams, editing, send, rtsp }: Props) {
  const t = useT();
  const system = useSystem();
  const client = useQueryClient();
  const go = useNav((s) => s.go);
  const draft = useDrafts((s) => s.drafts[camera.uid]);
  // Предупреждение — когда есть что отправлять: поля открыты всегда
  const changed = useBlockChanged({ owner: camera.uid, tab: "vid", id: "streams" });
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<Unit | null>(null);
  const leaving = useOwnSteps(camera.uid, REMOVE);
  // Удалит «Применить», шагом плана
  const remove = ({ uid, name, version }: Unit) => {
    setOwnSteps(camera.uid, REMOVE, [
      ...leaving,
      {
        item: { uid, delete: true },
        version,
        label: t("cam.stream.removeStep", { name }),
        result: t("cam.stream.willRemove"),
      },
    ]);
    toast(t("cam.stream.removeLater", { name }));
  };
  const url = shown(camera, draft, ["properties", "rtspUrl"]);
  const canAdd = kindsUnder(system, camera.kind).some((k) => system.kinds.get(k)?.implements?.includes("vms.stream/1"));
  return (
    <>
      {changed && send && (
        <div className="nt cv-push">
          <Icon name="triangle-alert" />
          {t("cam.streams.restart")}
        </div>
      )}
      <div className="cv-cols">
        {streams.map((s, i) => (
          <StreamColumn
            key={s.uid}
            camera={camera}
            stream={s}
            streams={streams}
            main={i === 0}
            cameraUrl={typeof url === "string" ? url : ""}
            rtsp={rtsp}
            editing={editing}
            send={send}
            onRemove={() => setRemoving(s)}
          />
        ))}
      </div>
      {!streams.length && <p className="sub">{t("cam.streams.empty")}</p>}
      {canAdd && send && (editing || !streams.length) && (
        <div className="ca-foot">
          <Button small onClick={() => setAdding(true)}>
            <Icon name="plus" />
            {t("cam.streams.add")}
          </Button>
        </div>
      )}
      {editing && !send && (
        <p className="sub">
          <Icon name="lock" size={13} /> {t("cam.streams.byCamera")}
        </p>
      )}
      <p className="sub cv-stub">{t("cam.streams.saved")}</p>
      <p className="sub">
        {t("cam.streams.detectorsAt")}{" "}
        <button
          type="button"
          className="lk"
          onClick={() => go({ app: "hw", node: camera.uid, tab: "det" }, { link: true })}
        >
          {t("cam.tab.det")}
        </button>
        .
      </p>
      {adding && (
        <AddDialog
          parent={camera}
          only="vms.stream/1"
          onClose={() => setAdding(false)}
          onCreated={() => void client.invalidateQueries({ queryKey: childrenKey(camera.uid) })}
        />
      )}
      {removing !== null && (
        <Confirm
          title={t("cam.stream.ask")}
          action={t("delete.action")}
          danger
          count={1}
          onConfirm={() => remove(removing)}
          onClose={() => setRemoving(null)}
        >
          <ul className="bk-del">
            <li>{t("cam.stream.ask1", { name: removing.name })}</li>
            <li>{t("cam.stream.ask2")}</li>
            <li>{t("cam.stream.ask3")}</li>
          </ul>
        </Confirm>
      )}
    </>
  );
}
