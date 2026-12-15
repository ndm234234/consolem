import type { ReactNode } from "react";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { Prop } from "../Prop";
import { useWebError, useWebText } from "./useWebText";
import { lastEdit, reservedOf, webErrors, type Port } from "./web";

/** Поле веб-сервера с ошибкой под ним. */
export function WebField({ unit, name, off = false }: { unit: Unit; name: Port | "urlPrefix"; off?: boolean }) {
  const t = useT();
  const { web, draft } = useWebText(unit);
  const say = useWebError();
  const error = say(webErrors(web, reservedOf(unit), lastEdit(draft))[name]);
  return (
    <div className="web-f">
      <Prop unit={unit} within="webServer" name={name} locked={off} label={t(`web.${name}`)} />
      <div className="fld-err">{error}</div>
    </div>
  );
}

export function WebCard({
  title,
  badge,
  off,
  children,
}: {
  title: string;
  badge?: string;
  off?: boolean;
  children: ReactNode;
}) {
  return (
    <section className="card">
      <div className="ch">
        {title}
        {badge !== undefined && (
          <>
            <span className="tfoot-gap" />
            <span className={off ? "bd off" : "bd"}>{badge}</span>
          </>
        )}
      </div>
      <div className="cb">{children}</div>
    </section>
  );
}
