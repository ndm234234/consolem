import { useId, useState } from "react";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { usePending } from "../../../core/deletion/deletion";
import { editUnit } from "../../../core/draft/drafts";
import { useT } from "../../../core/i18n/I18n";
import { canDelete, canRename, isWritable } from "../../../core/kinds/abilities";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { useUnitSchema } from "../../../form/useUnitSchema";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { AdviceList, StreamEdit } from "./StreamEdit";
import { StreamValues, Value } from "./StreamValues";
import { declaredIn, plain, useStream } from "./useStream";

interface Props {
  camera: Unit;
  stream: Unit;
  /** Потоки камеры: номер потока устройства может занять другой */
  streams: readonly Unit[];
  main: boolean;
  /** Адрес RTSP камеры */
  cameraUrl: string;
  rtsp: boolean;
  editing: boolean;
  /** Консоль пишет параметры в камеру */
  send: boolean;
  onRemove: () => void;
}

/** Один поток камеры: параметры текстом или полями. */
export function StreamColumn({ camera, stream, streams, main, cameraUrl, rtsp, editing, send, onRemove }: Props) {
  const t = useT();
  const system = useSystem();
  const id = useId();
  const schema = useUnitSchema(stream);
  const declared = declaredIn(schema?.properties);
  const { get, set } = useStream(camera, stream, main, declared);
  const pending = usePending(stream.uid);
  // Имя набирают: в план оно идёт по выходу из поля, а чужое новое имя набор не стирает
  const [typed, setTyped] = useState<string | null>(null);
  if (!schema) return null;
  const state = get("enabled") === false ? "off" : stream.status?.link === "offline" ? "bad" : "ok";
  const name = plain(get("name"));
  const hasUrl = rtsp || cameraUrl !== "" || streams.some((s) => s.properties["rtspUrl"]);
  const url =
    hasUrl &&
    (main || !editing || !isWritable(stream, "rtspUrl") ? (
      <Value label={t("cam.stream.url")} wide>
        {main ? cameraUrl || "—" : plain(get("rtspUrl")) || t("cam.stream.cameraUrl")}
      </Value>
    ) : (
      <div className="cv-f cv-f-url">
        <label htmlFor={id}>{t("cam.stream.url")}</label>
        <input
          id={id}
          value={plain(get("rtspUrl"))}
          placeholder={cameraUrl || t("cam.stream.urlSample")}
          spellCheck={false}
          autoComplete="off"
          onChange={(e) => set("rtspUrl", e.target.value.trim())}
        />
        <small className="sub">{t("cam.stream.urlHint")}</small>
      </div>
    ));
  return (
    <div className="cv-col" role="group" aria-label={stream.name}>
      <div className="cv-col-h">
        {editing && canRename(system, stream) ? (
          <input
            className="cv-name"
            value={typed ?? name}
            aria-label={t("cam.stream.nameLabel")}
            onChange={(e) => setTyped(e.target.value)}
            onBlur={() => {
              const value = typed?.trim();
              setTyped(null);
              if (value && value !== name) editUnit(stream, ["name"], value);
            }}
          />
        ) : (
          <b>{name}</b>
        )}
        {main && <span className="sub">{t("cam.stream.main")}</span>}
        <span className={state === "off" ? "pf-st" : `pf-st ${state}`}>{t(`cam.io.${state}`)}</span>
        {editing && send && !main && canDelete(system, stream.kind) && (
          <Button
            small
            className="btn-icon"
            disabled={pending !== undefined}
            title={t("cam.stream.delete")}
            aria-label={t("cam.stream.remove", { name: stream.name })}
            onClick={onRemove}
          >
            <Icon name="trash" />
          </Button>
        )}
      </div>
      {editing ? (
        <StreamEdit stream={stream} streams={streams} schema={schema} get={get} set={set} url={url} send={send} />
      ) : (
        <StreamValues get={get} url={url} declared={declared} />
      )}
      {editing && send && <AdviceList get={get} main={main} />}
    </div>
  );
}
