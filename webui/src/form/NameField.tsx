import { useQuery } from "@tanstack/react-query";
import { useId } from "react";
import type { Unit } from "../core/api/gen/contract.schemas";
import { shown } from "../core/draft/draft";
import { editUnit, useDrafts } from "../core/draft/drafts";
import { useT } from "../core/i18n/I18n";
import { isOf, isWritable } from "../core/kinds/abilities";
import { useSystem } from "../core/kinds/SystemProvider";
import { ChangedMark } from "./ChangedMark";
import { domainNameError, domainsQuery } from "./domainName";
import { useFieldError } from "./errorText";
import { useFocusable } from "../ui/fieldFocus";

/** Имя объекта: правка — в черновик. */
export function NameField({ unit }: { unit: Unit }) {
  const t = useT();
  const system = useSystem();
  const maxLength = system.kinds.get(unit.kind)?.nameSchema?.maxLength;
  const id = useId();
  const draft = useDrafts((s) => s.drafts[unit.uid]);
  const errorText = useFieldError();
  const refusal = useDrafts((s) => s.errors[unit.uid])?.find((e) => e.field === "/name");
  const refused = refusal !== undefined;
  const value = shown(unit, draft, ["name"]);
  const name = typeof value === "string" ? value : "";
  // Пустое имя идёт в черновик, как в старой. Своя проверка у поля — только у домена (сервер её не делает);
  // пустое имя другого объекта отклонит сервер, и поле станет красным
  const ofDomain = isOf(system, unit.kind, "core.domain/1");
  const edited = name !== unit.name;
  const others = useQuery({ ...domainsQuery, enabled: ofDomain && edited }).data ?? [];
  const own = ofDomain ? domainNameError(name, edited, unit.uid, others) : null;
  // Отказ сервера словами у поля, как в старой после «Применить»
  const error = own ? t(own) : refusal ? errorText(refusal) : null;
  const bad = refused || error !== null;
  const focusable = useFocusable(unit.uid, ["name"]);
  return (
    <div>
      <label htmlFor={id}>
        {t("card.name")}
        {edited && <ChangedMark />}
      </label>
      <input
        {...focusable}
        id={id}
        type="text"
        className={bad ? "bad sf-bad" : undefined}
        aria-invalid={bad}
        aria-describedby={error ? `${id}e` : undefined}
        maxLength={maxLength}
        value={name}
        disabled={!isWritable(unit, "name")}
        onChange={(e) => editUnit(unit, ["name"], e.target.value)}
      />
      {error && (
        <div className="fld-err" id={`${id}e`} role="alert">
          {error}
        </div>
      )}
    </div>
  );
}
