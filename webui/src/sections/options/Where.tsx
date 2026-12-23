import { askDomain, chooseDomain, useDomains } from "../../core/domain/domain";
import { useT } from "../../core/i18n/I18n";
import { Icon } from "../../ui/Icon";
import { isOffline, useShownDomains } from "./useSettings";

/** Где действуют значения страницы. each — страница показывает каждый домен своей строкой: что сказать вместо «значения разные». */
export function Where({ place = false, each }: { place?: boolean; each?: (n: number) => string }) {
  const t = useT();
  const all = useDomains().data ?? [];
  const shown = useShownDomains();
  if (place)
    return (
      <div className="op-where">
        <Icon name="monitor" />
        <span>{t("opt.wherePlace")}</span>
      </div>
    );
  const one = shown.length === 1 ? shown[0] : undefined;
  const lost = one && isOffline(one);
  return (
    <div className={lost ? "op-where op-where-off" : "op-where"}>
      <Icon name={lost ? "unplug" : "server"} />
      <span>
        {lost
          ? t("opt.whereLost", { x: one.name })
          : [
              one
                ? t("opt.whereOne", { x: one.name })
                : (each?.(shown.length) ?? t("opt.whereAll", { n: shown.length })),
              shown.some(isOffline) && t("opt.whereOffline"),
            ]
              .filter(Boolean)
              .join(" ")}
      </span>
      {lost ? (
        <button type="button" className="lk lk-act" onClick={() => chooseDomain(null)}>
          {t("rail.allDomains")}
        </button>
      ) : (
        all.length > 1 && (
          // Открывает список доменов в рельсе, со счётчиками, как в старой
          <button
            type="button"
            className="lk lk-act"
            onClick={(e) => {
              e.stopPropagation();
              askDomain();
            }}
          >
            {t(one ? "opt.otherDomain" : "opt.pickDomain")}
          </button>
        )
      )}
    </div>
  );
}
