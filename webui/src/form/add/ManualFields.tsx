import type { ReactNode } from "react";
import { useT } from "../../core/i18n/I18n";
import { useText } from "../../core/i18n/useText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { ipNumber } from "./addresses";
import { hasField, isCamera, isGbt, isRtsp, modelSchema, ownAddress, type Device } from "./device";
import { DeviceField, type DeviceFieldProps, type FieldName } from "./DeviceField";
import { GbtNote, type SipUsers } from "./GbtNote";
import type { Issue } from "./issues";
import { AcfaAddress, AddressHints, EventServer, OffField, RangeFields, type RangeProps } from "./ManualAddress";
import { InputsField, ModelParams } from "./ModelParams";
import { useProbe } from "./Probe";
import { ADDRESS_ID, RtspFields } from "./RtspChannels";
import type { Facts } from "./useFacts";
import { canMotionRule } from "../storage/motionRule";

interface Props {
  device: Device;
  facts: Facts;
  serverId: string;
  issues: readonly Issue[];
  shown: ReadonlySet<string>;
  sips: SipUsers;
  range: RangeProps["range"] | null;
  /** Сервер источника событий */
  own: string;
  setOwn: (uid: string) => void;
  /** Показать ошибку поля; без имени — все */
  onShow: (name?: string) => void;
  /** Вставили «первый-последний» */
  onRange: (first: string, last: string) => boolean;
  onChange: (device: Device) => void;
}
export function ManualFields(props: Props) {
  const { device, facts, serverId, issues, range, onShow, onRange, onChange } = props;
  const t = useT();
  const system = useSystem();
  const schema = modelSchema(system, device);
  const camera = isCamera(system, device.kind);
  const rtsp = isRtsp(system, device);
  const gbt = isGbt(system, device);
  const acfa = system.kinds.get(device.kind)?.implements?.includes("vms.acs/1") === true;
  const event = !camera && !acfa;
  const special = ownAddress(system, device);
  const has = (name: FieldName) => hasField(schema, name);
  const probe = useProbe(device, (model) => onChange({ ...device, model }));
  const asks = !rtsp && !gbt && !special && !acfa && has("ip");
  const enter = () => {
    onShow();
    if (asks && !range && !issues.length && ipNumber(device.ip) !== null) probe.run();
  };
  const paste = (text: string) => {
    const [, a = "", b = ""] = /^\s*([\d.]+)\s*-\s*([\d.]+)\s*$/.exec(text) ?? [];
    return ipNumber(a) !== null && ipNumber(b) !== null && onRange(a, b);
  };
  const field = (name: FieldName, className = "", more: Partial<DeviceFieldProps> = {}) => (
    <DeviceField
      key={name}
      {...{ name, device, facts, serverId, issues, className, onChange }}
      small={false}
      onBlur={() => onShow(name)}
      {...more}
    />
  );
  const address = (label?: string): Partial<DeviceFieldProps> => ({
    id: ADDRESS_ID,
    label,
    onEnter: enter,
    onPaste: paste,
  });
  const port = has("port") && field("port", "", { onEnter: enter, ...(gbt && { title: t("add.sipPortHint") }) });
  return (
    <>
      {field("vendor", "", { plainList: event })}
      {field("model", "dev-span2", {
        ...(rtsp && { placeholder: t("add.optional") }),
        after: asks && (
          <Button small busy={probe.busy} title={t("add.probe.hint")} onClick={probe.run}>
            <Icon name="search" /> {t("add.probe")}
          </Button>
        ),
      })}
      <InputsField device={device} serverId={serverId} onChange={onChange} />
      {rtsp ? (
        <RtspFields device={device} onChange={onChange} />
      ) : gbt ? (
        <>
          {field("ip", "full", {
            ...address(t("add.f.gbt")),
            placeholder: "34020000001320000008@34020000002000000001",
          })}
          <GbtNote device={device} serverId={serverId} users={props.sips} onChange={onChange} />
          {port}
        </>
      ) : range ? (
        <RangeFields range={range} shown={props.shown} port={device.port} facts={facts} onShow={onShow} onEnter={enter}>
          {field("ip", "", address(t("add.f.firstIp")))}
          {port}
        </RangeFields>
      ) : acfa ? (
        <AcfaAddress />
      ) : (
        has("ip") && (
          <>
            {field(
              "ip",
              special ? (has("port") ? "dev-addr3" : "full") : "",
              address(event ? t("add.f.posAddress") : undefined),
            )}
            {event && <EventServer facts={facts} value={props.own} onChange={props.setOwn} />}
            {port}
            {special && <AddressHints device={device} shown={props.shown.has("ip")} />}
          </>
        )
      )}
      {gbt ? (
        <>
          <OffField label={t("add.f.login")} text={t("add.noGbt")} />
          <OffField label={t("add.f.password")} text={t("add.noGbt")} />
        </>
      ) : (
        <>
          {has("login") && field("login")}
          {has("password") && field("password")}
        </>
      )}
      {field(
        "identifier",
        "dev-field",
        range ? { disabled: true, title: t("add.rangeId"), device: { ...device, identifier: "" } } : {},
      )}
      {field("short")}
      {event ? <OffField label={t("add.f.name")} text={t("add.auto")} note={t("add.posName")} /> : field("name")}
      {camera && <Recording {...props} field={field} />}
      <ModelParams device={device} serverId={serverId} onChange={onChange} />
    </>
  );
}

type FieldOf = (name: FieldName, className?: string, more?: Partial<DeviceFieldProps>) => ReactNode;
function Recording({ device, field }: Props & { field: FieldOf }) {
  const t = useT();
  const system = useSystem();
  return (
    <>
      {field("folder")}
      {field("archive", "dev-c1")}
      {field("record", "", { label: t("add.f.recording") })}
      {device.archive && device.record === "sched" ? (
        field("schedule", "dev-slot")
      ) : (
        <div className="dev-slot off" aria-hidden />
      )}
      {field("lat", "dev-c1")}
      {field("lon")}
      {field("azimuth")}
      {device.archive && device.record === "motion" && (
        <p className="motion-note">
          {t(
            !canMotionRule(system)
              ? "add.motionHintNoRule"
              : system.feature("autoRules")
                ? "add.motionHint"
                : "add.motionHintConsole",
          )}
        </p>
      )}
    </>
  );
}

export function HowMany({ many, onChange }: { many: boolean; onChange: (many: boolean) => void }) {
  const t = useT();
  return (
    <div className="full dev-ipmode">
      <span className="dev-ipmode-lb">{t("add.howMany")}</span>
      <span className="vw-seg" role="group" aria-label={t("add.howManyLabel")}>
        {[false, true].map((value) => (
          <button
            key={String(value)}
            type="button"
            className="vw-segb"
            aria-pressed={value === many}
            onClick={() => onChange(value)}
          >
            {t(value ? "add.many" : "add.one")}
          </button>
        ))}
      </span>
    </div>
  );
}

interface KindProps {
  kinds: readonly string[];
  kind: string;
  onChange: (kind: string) => void;
}
export function KindChoice({ kinds, kind, onChange }: KindProps) {
  const t = useT();
  const text = useText();
  const system = useSystem();
  const nameOf = (k: string) =>
    isCamera(system, k)
      ? t("add.kind.camera")
      : system.kinds.get(k)?.implements?.includes("vms.acs/1")
        ? t("add.kind.acfa")
        : text(system.kinds.get(k)?.label);
  return (
    <div className="dev-man-type">
      <label htmlFor="add-kind">{t("add.kind")}</label>
      <select id="add-kind" value={kind} onChange={(e) => onChange(e.target.value)}>
        {kinds.map((k) => (
          <option key={k} value={k}>
            {nameOf(k)}
          </option>
        ))}
      </select>
    </div>
  );
}
