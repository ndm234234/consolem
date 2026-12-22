import { useT } from "../../../core/i18n/I18n";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { Menu } from "../../../ui/Menu";
import { errorsOf, isShown, isSupported, type Provider, type ProviderId } from "./model";
import type { Maps } from "./useMaps";

interface Props {
  maps: Maps;
  selected: ProviderId | undefined;
  readOnly: boolean;
  onSelect: (id: ProviderId) => void;
}
/** Поставщики карт домена. Своего изображения в списке нет: оно есть всегда. */
export function ProviderList({ maps, selected, readOnly, onSelect }: Props) {
  const t = useT();
  const { providers, free } = maps;
  return (
    <div className="card mp-list">
      <div className="ch">{t("maps.title")}</div>
      <div className="cb">
        {providers.map((p) => (
          <button
            key={p.id}
            type="button"
            className={p.id === selected ? "it on" : "it"}
            aria-current={p.id === selected || undefined}
            onClick={() => {
              onSelect(p.id);
            }}
          >
            <Icon name="layout-grid" />
            <span className={p.edit?.removed ? "mp-gone" : undefined}>
              {maps.nameOf(p)}
              {maps.nameOf(p) !== maps.labelOf(p.id) && <small>{maps.labelOf(p.id)}</small>}
            </span>
            <Marks maps={maps} provider={p} />
          </button>
        ))}
        {!providers.length && <p className="sub">{t(readOnly ? "maps.none" : "maps.empty")}</p>}
        {!readOnly && (
          <Menu
            button={
              <Button small disabled={!free.length} title={free.length ? undefined : t("maps.allAdded")}>
                <Icon name="plus" size={14} />
                {t("maps.add")}
              </Button>
            }
            items={free.map((id) => ({
              id,
              label: maps.labelOf(id),
              onPick: () => {
                maps.add(id);
                onSelect(id);
              },
            }))}
          />
        )}
        <p className="sub mp-note">{t("maps.image")}</p>
        {!readOnly && free.includes("osm") && <p className="sub mp-note">{t("maps.ownServer")}</p>}
      </div>
    </div>
  );
}

/** Сначала то, что мешает применить, затем правка, затем «выключен». */
function Marks({ maps, provider }: { maps: Maps; provider: Provider }) {
  const t = useT();
  const broken = errorsOf(provider).length > 0 || maps.refusal?.id === provider.id;
  const state = provider.edit?.removed
    ? "removed"
    : broken
      ? "bad"
      : provider.edit?.added
        ? "new"
        : maps.countOf(provider)
          ? "edited"
          : null;
  const alien = !isSupported(provider);
  return (
    <>
      {state && (
        <span className={state === "bad" ? "tag mp-bad" : "tag"} title={t(`maps.mark.${state}.tip`)}>
          {t(`maps.mark.${state}`)}
        </span>
      )}
      {!provider.edit?.removed && alien && (
        <span className="tag mp-bad" title={t("maps.mark.alien.tip")}>
          {t("maps.mark.alien")}
        </span>
      )}
      {!provider.edit?.removed && !alien && !isShown(provider) && (
        <span className="tag" title={t("maps.mark.off.tip")}>
          {t("maps.mark.off")}
        </span>
      )}
    </>
  );
}
