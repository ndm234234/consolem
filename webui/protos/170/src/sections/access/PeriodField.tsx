import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { hasProfile } from "../../core/kinds/system";
import { useSystem } from "../../core/kinds/SystemProvider";
import { unitsQuery } from "../../core/units/lists";
import { toast } from "../../ui/toasts";
import { Labeled } from "./Controls";
import { minutesOf, typedOf, type Parts } from "./schedulePeriod";

interface PeriodProps {
  /** Минуты */
  value: number;
  disabled: boolean;
  onChange: (minutes: number) => void;
}
const KEYS = ["d", "h", "m"] as const;
/** Промежуток: дни, часы и минуты. В черновик уходит, когда вышли из всех трёх полей: половина ввода — ещё не промежуток. */
export function PeriodField({ value, disabled, onChange }: PeriodProps) {
  const t = useT();
  const [typed, setTyped] = useState<Parts | null>(null);
  const shown = typed ?? typedOf(value);
  const minutes = minutesOf(shown);
  const save = () => {
    setTyped(null);
    if (minutes === null) toast(t("ldap.auto.bad"));
    else if (minutes !== value) onChange(minutes);
  };
  return (
    <div
      role="group"
      aria-label={t("ldap.auto.length")}
      onBlur={(e) => typed && !e.currentTarget.contains(e.relatedTarget) && save()}
      onKeyDown={(e) => e.key === "Enter" && typed && save()}
    >
      <label>{t("ldap.auto.length")}</label>
      <div className="ldap-period">
        {KEYS.map((key) => (
          <span key={key}>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="off"
              aria-label={t(`ldap.auto.part.${key}`)}
              className={minutes === null ? "bad" : undefined}
              value={shown[key]}
              disabled={disabled}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setTyped({ ...shown, [key]: e.target.value })}
            />{" "}
            {t(`ldap.auto.unit.${key}`)}
          </span>
        ))}
      </div>
      <small className={minutes === null ? "acc-bad" : "acc-cmt"}>{t("ldap.auto.limits")}</small>
    </div>
  );
}

/** Какой сервер синхронизирует каталог. */
export function SyncServer({
  value,
  disabled,
  onChange,
}: {
  value: string | null;
  disabled: boolean;
  onChange: (id: string | null) => void;
}) {
  const t = useT();
  const { kinds } = useSystem();
  const servers = useQuery({
    ...unitsQuery({ implements: "vms.server/1" }),
    enabled: hasProfile(kinds, "vms.server/1"),
  }).data;
  const known = !value || servers?.some((u) => u.uid === value);
  return (
    <Labeled label={t("ldap.auto.server")}>
      {(id) => (
        <select id={id} value={value ?? ""} disabled={disabled} onChange={(e) => onChange(e.target.value || null)}>
          <option value="">{t("ldap.auto.anyServer")}</option>
          {!known && <option value={value}>{servers ? t("ldap.auto.serverGone") : t("common.loading")}</option>}
          {servers?.map((u) => (
            <option key={u.uid} value={u.uid}>
              {u.name}
            </option>
          ))}
        </select>
      )}
    </Labeled>
  );
}
