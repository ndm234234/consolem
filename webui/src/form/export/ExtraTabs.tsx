import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Icon } from "../../ui/Icon";
import { Popover } from "../../ui/Popover";
import { Card, Check, Errors, Line, NumberInput, Select } from "./fields";
import { PopoverFoot } from "./PopoverFoot";
import { formatOf, NUMBERS, tabOfField } from "./order";
import type { Ordering } from "./useOrder";

interface Props {
  ordering: Ordering;
}

/** У кадра действует только разрешение. */
export function QualityTab({ ordering }: Props) {
  const t = useT();
  const codecName = useCodecName();
  const { order, set, frame, reference, errorsAt } = ordering;
  const codecs = formatOf(order, reference)?.codecs ?? ["source"];
  const listed = (list: typeof reference.compression) => list.map(({ id, label }) => [id, label ?? id] as const);
  return (
    <Card title={t(frame ? "exp.tab.frameQuality" : "exp.tab.quality")}>
      <Line label={t("exp.codec")} off={frame}>
        <Select
          label={t("exp.codec")}
          value={order.codec}
          options={codecs.map((c) => [c, codecName(c)] as const)}
          disabled={frame}
          onChange={(codec) => {
            set({ codec });
          }}
        />
      </Line>
      <Line label={t("exp.compression")} off={frame}>
        <Select
          label={t("exp.compression")}
          value={order.compression}
          options={listed(reference.compression)}
          disabled={frame}
          onChange={(compression) => {
            set({ compression });
          }}
        />
      </Line>
      <Line label={t(frame ? "exp.frameResolution" : "exp.resolution")}>
        <Select
          label={t(frame ? "exp.frameResolution" : "exp.resolution")}
          value={order.resolution}
          options={listed(reference.resolutions)}
          onChange={(resolution) => {
            set({ resolution });
          }}
        />
      </Line>
      <Line label={t("exp.fps")} off={frame}>
        <Select
          label={t("exp.fps")}
          value={String(order.fpsDivisor)}
          options={reference.fpsDivisors.map(
            (n) => [String(n), n === 1 ? t("exp.fpsFull") : t("exp.fpsPart", { n })] as const,
          )}
          disabled={frame}
          onChange={(n) => {
            set({ fpsDivisor: Number(n) });
          }}
        />
      </Line>
      {frame && <p className="sub">{t("exp.frameQualityNote")}</p>}
      <Errors ordering={ordering} list={errorsAt("/quality").filter((e) => tabOfField(e.field) === "quality")} />
    </Card>
  );
}

const CODECS: Record<string, string> = { mpeg4: "MPEG4", mjpeg: "MJPEG", h264: "H.264" };
export function useCodecName() {
  const t = useT();
  return (id: string) => (id === "source" ? t("exp.sourceCodec") : (CODECS[id] ?? id));
}

export function SpecialTab({ ordering }: Props) {
  const t = useT();
  const { feature } = useSystem();
  const { order, set, reference, units, errorsAt } = ordering;
  const hasPlayer = formatOf(order, reference)?.player === true && feature("exportPlayer");
  const hasSound = feature("exportAudio") && units.some((u) => !!u.properties["audioDeviceId"]);
  return (
    <Card title={t("exp.tab.special")}>
      <div className="exp-ln">
        <Check
          label={t("exp.player")}
          checked={order.player && hasPlayer}
          disabled={!hasPlayer}
          onChange={(player) => {
            set({ player });
          }}
        />
      </div>
      {!hasPlayer && <p className="sub">{t("exp.noPlayer")}</p>}
      {hasSound && (
        <>
          <div className="exp-ln">
            <Check
              label={t("exp.audio")}
              checked={order.audio}
              onChange={(audio) => {
                set({ audio });
              }}
            />
          </div>
          <p className="sub">{t("exp.audioNote")}</p>
        </>
      )}
      <Line label={t("exp.maxFile")} error={<Errors ordering={ordering} list={errorsAt(NUMBERS.maxFile)} />}>
        <NumberInput
          label={t("exp.maxFile")}
          value={order.maxFileMb}
          onChange={(maxFileMb) => {
            set({ maxFileMb });
          }}
        />
      </Line>
      {feature("exportTranscode") && (
        <>
          <Line
            label={t("exp.maxFps")}
            help={t("exp.maxFpsNote")}
            error={<Errors ordering={ordering} list={errorsAt(NUMBERS.maxFps)} />}
          >
            <NumberInput
              label={t("exp.maxFps")}
              value={order.maxFps}
              onChange={(maxFps) => {
                set({ maxFps });
              }}
            />
          </Line>
          <Line label={t("exp.speed")} error={<Errors ordering={ordering} list={errorsAt(NUMBERS.speed)} />}>
            <NumberInput
              label={t("exp.speed")}
              value={order.speed}
              onChange={(speed) => {
                set({ speed });
              }}
            />
          </Line>
        </>
      )}
      <Errors ordering={ordering} list={errorsAt("/special").filter((e) => e.field !== NUMBERS.maxFile)} />
    </Card>
  );
}

/** Треки детекторов и маркеры закладок. */
export function HighlightTab({ ordering }: Props) {
  const t = useT();
  const { order, set, errorsAt } = ordering;
  const { detectorIds } = order;
  return (
    <Card title={t("exp.tab.highlight")}>
      <Line label={t("exp.tracks")} help={t("exp.tracksNote")}>
        <div className="exp-anchor">
          <Popover
            className="exp-pop"
            gap={4}
            button={
              <button type="button" className="btn s">
                {detectorIds.length ? t("exp.chosen", { n: detectorIds.length }) : t("exp.pickDetectors")}
              </button>
            }
          >
            <Detectors ordering={ordering} />
            <PopoverFoot />
          </Popover>
        </div>
      </Line>
      <div className="exp-ln">
        <Check
          label={t("exp.bookmarks")}
          checked={order.bookmarks}
          onChange={(bookmarks) => {
            set({ bookmarks });
          }}
        />
      </div>
      <Errors ordering={ordering} list={errorsAt("/highlight")} />
    </Card>
  );
}

function Detectors({ ordering }: Props) {
  const t = useT();
  const { order, set, units, detectors } = ordering;
  const cameras = detectors?.filter((c) => c.items.length);
  return (
    <div className="exp-pop-list">
      {cameras?.map(({ camera, items }) => (
        <div key={camera}>
          <div className="exp-tg">
            <span className="ici">
              <Icon name="cctv" />
            </span>
            {units.find((u) => u.uid === camera)?.name ?? camera}
          </div>
          {items.map(({ uid, name }) => (
            <label key={uid} className="exp-ti">
              <input
                type="checkbox"
                checked={order.detectorIds.includes(uid)}
                onChange={(e) => {
                  const rest = order.detectorIds.filter((id) => id !== uid);
                  set({ detectorIds: e.target.checked ? [...rest, uid] : rest });
                }}
              />
              <span className="ici">
                <Icon name="scan-eye" />
              </span>
              {name}
            </label>
          ))}
        </div>
      ))}
      {!cameras?.length && (
        <p className="sub" style={{ padding: 12 }}>
          {t(cameras ? "exp.noDetectors" : "common.loading")}
        </p>
      )}
    </div>
  );
}

export function PrivacyTab({ ordering }: Props) {
  const t = useT();
  const { order, set, reference, errorsAt } = ordering;
  return (
    <Card title={t("exp.tab.privacy")}>
      <Line label={t("exp.hide")} help={t("exp.hideNote")}>
        <Select
          label={t("exp.hide")}
          value={order.privacy}
          options={reference.privacyModes.map((m) => [m, t(`exp.hide.${m}`)] as const)}
          onChange={(value) => {
            set({ privacy: reference.privacyModes.find((m) => m === value) ?? "none" });
          }}
        />
      </Line>
      <Errors ordering={ordering} list={errorsAt("/privacy")} />
    </Card>
  );
}
