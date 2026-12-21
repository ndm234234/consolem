import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";

interface Props {
  id?: string;
  label?: string;
  className: string;
  /** Хранилище; "" — не пишет; null — хранилища нет или оно у отмеченных камер разное */
  value: string | null;
  /** Что сказать вместо хранилища, когда value = null */
  hint?: string;
  /** Пункт «Не пишет»; null — без него */
  off: string | null;
  autoFocus?: boolean;
  onBlur?: () => void;
  homes: readonly Unit[];
  /** Имя хранилища, которого нет среди доступных */
  nameOf: (id: string) => string;
  disabled: boolean;
  title?: string | undefined;
  onPick: (archiveId: string | null) => void;
}
const MIXED = "+mixed";
/** Куда пишет камера: хранилища сервера, сетевые или «Не пишет». */
export function HomeSelect({
  id,
  label,
  className,
  value,
  homes,
  nameOf,
  disabled,
  title,
  hint,
  off,
  autoFocus,
  onBlur,
  onPick,
}: Props) {
  const t = useT();
  const options = (list: readonly Unit[]) =>
    list.map((a) => (
      <option key={a.uid} value={a.uid}>
        {a.name}
      </option>
    ));
  const own = homes.filter((a) => a.parentId !== null);
  const net = homes.filter((a) => a.parentId === null);
  return (
    <select
      id={id}
      aria-label={label}
      className={className}
      title={title ?? (value ? nameOf(value) : undefined)}
      value={value ?? MIXED}
      disabled={disabled}
      autoFocus={autoFocus}
      onBlur={onBlur}
      onChange={(e) => onPick(e.target.value || null)}
    >
      {value === null && (
        <option value={MIXED} disabled>
          {hint ?? t("scam.mixed")}
        </option>
      )}
      {off !== null && <option value="">{off}</option>}
      {value && !homes.some((a) => a.uid === value) && <option value={value}>{nameOf(value)}</option>}
      {own.length > 0 && <optgroup label={t("scam.own")}>{options(own)}</optgroup>}
      {net.length > 0 && <optgroup label={t("scam.net")}>{options(net)}</optgroup>}
    </select>
  );
}
