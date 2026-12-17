import type { CatalogReadError } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";

/** Что каталог не отдал и почему. */
export function ReadErrors({ errors }: { errors: readonly CatalogReadError[] }) {
  const t = useT();
  return errors.map(({ source, reason }) => (
    <div key={`${source}:${reason}`} className="nt err" role="status">
      {t(`ldap.read.${source}`, { why: t(`ldap.read.why.${reason}`) })}
    </div>
  ));
}
