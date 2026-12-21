import { compareText } from "../../core/i18n/compare";
import { useId, useState, type ReactNode } from "react";
import { useT } from "../../core/i18n/I18n";
import type { MessageKey } from "../../core/i18n/languages";
import { useText } from "../../core/i18n/useText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Combo } from "../../ui/Combo";
import { PasswordInput } from "../PasswordInput";
import { isGbt, modelSchema, modelsOf, RECORD, vendorsOf, withModel, withVendor, type Device } from "./device";
import type { Issue } from "./issues";
import { ModelWarn } from "./ModelWarn";
import { useAdd } from "./store";
import type { Facts } from "./useFacts";

export type FieldName =
  | "vendor"
  | "model"
  | "ip"
  | "port"
  | "login"
  | "password"
  | "identifier"
  | "short"
  | "name"
  | "folder"
  | "archive"
  | "record"
  | "schedule"
  | "lat"
  | "lon"
  | "azimuth"
  | "rtsp";

const HINT: Partial<Record<FieldName, MessageKey>> = {
  login: "add.auto",
  identifier: "add.auto",
  short: "add.auto",
  name: "add.byDefault",
  lat: "add.notSet",
  lon: "add.notSet",
  azimuth: "add.notSet",
};
const TIP: Partial<Record<FieldName, MessageKey>> = {
  identifier: "add.idRule",
  lat: "add.geoHint",
  lon: "add.geoHint",
  azimuth: "add.geoHint",
};
const ID_MAX = 50;

export interface DeviceFieldProps {
  name: FieldName;
  device: Device;
  facts: Facts;
  /** Сервер, на который встанет устройство: от него — хранилища */
  serverId: string;
  id?: string;
  title?: string | undefined;
  /** Производители — простой список, без поиска */
  plainList?: boolean;
  /** Подпись, если не обычная */
  label?: string | undefined;
  issues?: readonly Issue[];
  /** Текст ошибки ID под полем; в плане ошибка названа над строкой */
  idNote?: boolean;
  disabled?: boolean | undefined;
  /** Малое поле: в карточке, а не в форме */
  small?: boolean;
  /** Класс поля в сетке */
  className?: string;
  /** Папка, если своей у устройства нет */
  folder?: string | undefined;
  placeholder?: string | undefined;
  /** Рядом с полем */
  after?: ReactNode;
  /** Под полем */
  below?: ReactNode;
  onBlur?: () => void;
  onEnter?: () => void;
  onPaste?: (text: string) => boolean;
  onChange: (device: Device) => void;
}
/** Поле устройства: подпись, ввод, ошибка. */
export function DeviceField(props: DeviceFieldProps) {
  const { name, device, issues, className, after, below } = props;
  const t = useT();
  const system = useSystem();
  const text = useText();
  const auto = useId();
  const id = props.id ?? auto;
  const schema = modelSchema(system, device).properties?.[name];
  const issue = issues?.find((x) => x.field === name && x.bad);
  // Модель называет адрес по-своему: «Адрес потока», «Адрес USB-камеры»
  const label =
    name === "ip" && schema?.examples
      ? text(schema["x-label"])
      : name === "port" && isGbt(system, device)
        ? t("add.f.sipPort")
        : t(`add.f.${name}`);
  // Запись в хранилища настраивает тот, у кого «Настройка архивов»
  const noArchives = (name === "archive" || name === "record") && !system.allows("ARCHIVES_SETUP");
  const field = <Control {...props} disabled={noArchives || props.disabled} id={id} invalid={issue !== undefined} />;
  const control = noArchives ? <span title={t("rights.add.noArchives")}>{field}</span> : field;
  return (
    <div className={className}>
      <label htmlFor={id} className={name === "identifier" && issue ? "dev-id-bad-lb" : undefined}>
        {props.label ?? label}
      </label>
      {after || name === "model" ? (
        <div className="inline-field">
          {control}
          {name === "model" && <ModelWarn device={device} />}
          {after}
        </div>
      ) : (
        control
      )}
      {below}
      {noArchives && name === "archive" && <p className="sub">{t("rights.add.noArchives")}</p>}
      {name === "identifier" ? (
        issue && props.idNote !== false && <p className="dev-id-note err">{t(issue.key, issue.values)}</p>
      ) : (
        <p className="dev-err" aria-live="polite" hidden={!issue}>
          {issue && t(issue.key, issue.values)}
        </p>
      )}
    </div>
  );
}

type ControlProps = DeviceFieldProps & { id: string; invalid: boolean };
function Control(props: ControlProps) {
  const { name, id, device, facts, serverId, disabled, small = true, invalid, folder, onChange } = props;
  const t = useT();
  const system = useSystem();
  const put = (value: string) => onChange({ ...device, [name]: value });
  // У ID рамка ошибки своя и вне карточки, как в старой
  const bad = small || name === "identifier" ? "dev-id-bad" : "dev-bad";
  const cls = [small && "dev-inline-input", invalid && bad].filter(Boolean).join(" ");
  const combo = { id, disabled, invalid, className: cls };
  switch (name) {
    case "vendor":
    case "model": {
      const list = name === "vendor" ? vendorsOf(system, device.kind) : modelsOf(system, device.kind, device.vendor);
      if (props.plainList && name === "vendor" && list.length)
        return (
          <select id={id} value={device.vendor} onChange={(e) => onChange(withVendor(system, device, e.target.value))}>
            {list.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        );
      // Модель найденного устройства остаётся, у вводимого вручную — пустая
      const change = (v: string) =>
        name === "vendor" ? withVendor(system, device, v, small ? device.model : "") : withModel(system, device, v);
      const options = name === "vendor" ? list.sort((a, b) => compareText(a, b)) : list;
      return (
        <Combo
          {...combo}
          free
          first={name === "vendor"}
          placeholder={props.placeholder}
          value={device[name]}
          options={options.map((v) => ({ value: v, label: v }))}
          onChange={(v) => onChange(change(v))}
        />
      );
    }
    case "folder":
      return <FolderCombo {...combo} facts={facts} fallback={folder} value={device.folder} onChange={put} />;
    case "archive":
      return (
        <Combo
          {...combo}
          value={device.archive}
          options={[{ value: "", label: t("add.notSet") }, ...facts.archiveOptions(serverId)]}
          onChange={(v) =>
            onChange({ ...device, archive: v, record: v ? (device.archive ? device.record : "motion") : "none" })
          }
        />
      );
    case "record":
    case "schedule":
      return <Select {...props} />;
    case "password":
      return (
        <PasswordInput
          id={id}
          className="dev-inline-input dev-pass-input"
          value={device.password}
          disabled={disabled}
          onChange={put}
        />
      );
    case "identifier":
      return <IdentifierInput {...props} cls={cls} />;
    default:
      return <TextInput {...props} cls={cls} />;
  }
}

interface FolderProps {
  id: string;
  className?: string;
  disabled?: boolean | undefined;
  facts: Pick<Facts, "folders">;
  /** Папка мастера: пустое значение — она */
  fallback?: string | undefined;
  empty?: string;
  value: string;
  onChange: (uid: string) => void;
}
/** Папка домена с путём. */
export function FolderCombo({ facts, fallback, empty, ...rest }: FolderProps) {
  const t = useT();
  const own = useAdd((s) => s.folder);
  const def = facts.folders.find((f) => f.value === (fallback ?? own))?.label;
  const none = empty ?? (def ? t("add.folderDefault", { name: def }) : t("add.noFolder"));
  return <Combo {...rest} options={[{ value: "", label: none }, ...facts.folders]} />;
}

function Select({ name, id, device, facts, disabled, small = true, invalid, onChange }: ControlProps) {
  const t = useT();
  const common = {
    id,
    disabled,
    className: [small && "dev-inline-select", invalid && "dev-bad"].filter(Boolean).join(" ") || undefined,
  };
  if (name === "record" && !device.archive)
    return (
      <select {...common} disabled tabIndex={-1}>
        <option>—</option>
      </select>
    );
  if (name === "record")
    return (
      <select
        {...common}
        value={device.record}
        onChange={(e) => onChange({ ...device, record: RECORD.find((r) => r === e.target.value) ?? "none" })}
      >
        {facts.modes(device.archive).map((m) => (
          <option key={m} value={m}>
            {t(m === "none" && device.archive ? "scam.byRule" : `add.record.${m}`)}
          </option>
        ))}
      </select>
    );
  if (!facts.schedules.length) return <p className="sub rec-sched-none">{t("add.noSchedules")}</p>;
  const known = facts.schedules.find((s) => s.id === device.schedule);
  return (
    <select
      {...common}
      value={known?.id ?? ""}
      title={known?.name}
      onChange={(e) => onChange({ ...device, schedule: e.target.value })}
    >
      {!known && (
        <option value="" disabled>
          {t("add.pickSchedule")}
        </option>
      )}
      {facts.schedules.map((s) => (
        <option key={s.id} value={s.id}>
          {s.name}
        </option>
      ))}
    </select>
  );
}

function TextInput({ name, id, device, disabled, invalid, cls, ...props }: ControlProps & { cls: string }) {
  const t = useT();
  const system = useSystem();
  const example = modelSchema(system, device).properties?.ip?.examples?.[0] ?? "192.168.1.100";
  const hint = HINT[name] ? t(HINT[name]) : name === "ip" ? String(example) : undefined;
  const tip = TIP[name];
  if (name === "archive" || name === "record") return null;
  return (
    <input
      id={id}
      type={name === "port" ? "number" : "text"}
      {...(name === "port" && { min: 1, max: 65535 })}
      className={cls || undefined}
      disabled={disabled}
      aria-invalid={invalid ? true : undefined}
      value={device[name]}
      placeholder={props.placeholder ?? hint}
      title={props.title ?? (tip && t(tip))}
      inputMode={name === "lat" || name === "lon" || name === "azimuth" ? "decimal" : undefined}
      spellCheck={false}
      autoComplete="off"
      onBlur={props.onBlur}
      onKeyDown={(e) => {
        if (e.key === "Enter") props.onEnter?.();
      }}
      onPaste={(e) => {
        if (props.onPaste?.(e.clipboardData.getData("text"))) e.preventDefault();
      }}
      onChange={(e) => props.onChange({ ...device, [name]: e.target.value })}
    />
  );
}

/** ID: лишние знаки поле не принимает. */
function IdentifierInput({ id, title, device, disabled, invalid, cls, onChange }: ControlProps & { cls: string }) {
  const t = useT();
  const [cut, setCut] = useState(false);
  return (
    <>
      <input
        id={id}
        className={cls || undefined}
        maxLength={ID_MAX}
        spellCheck={false}
        autoComplete="off"
        disabled={disabled}
        aria-invalid={invalid}
        value={device.identifier}
        placeholder={t("add.auto")}
        title={title ?? t("add.idRule")}
        onChange={(e) => {
          const clean = e.target.value.replace(/[^A-Za-z0-9_]/g, "");
          setCut(clean !== e.target.value);
          onChange({ ...device, identifier: clean });
        }}
      />
      {!invalid && (
        <p className="dev-id-note" aria-live="polite">
          {cut && t("add.idCut")}
        </p>
      )}
    </>
  );
}
