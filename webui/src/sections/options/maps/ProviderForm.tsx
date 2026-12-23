import { useState } from "react";
import { useT } from "../../../core/i18n/I18n";
import { Button } from "../../../ui/Button";
import { Confirm } from "../../../ui/Confirm";
import { MapsBlock } from "./MapsBlock";
import type { MapsCard } from "./finds";
import { defaultAt, isSupported, LAYERS, PROVIDER_KEYS, schemaAt, type Provider, type SecretName } from "./model";
import { EnabledField, SecretField, TextField, ViewFields } from "./ProviderFields";
import type { Maps } from "./useMaps";

interface Props {
  maps: Maps;
  provider: Provider;
  readOnly: boolean;
  /** Карточка, к которой пришли из поиска */
  lit: MapsCard | undefined;
}
/** Настройки выбранного поставщика карт. */
export function ProviderForm({ maps, provider, readOnly, lit }: Props) {
  const t = useT();
  const [asking, setAsking] = useState(false);
  const title = maps.nameOf(provider);
  const { main, search } = PROVIDER_KEYS[provider.id];
  const own = maps.keysOf(provider.id);
  const of = { maps, provider, readOnly };
  const has = (path: string) => schemaAt(provider.schema, path) !== undefined;
  const keys = (names: readonly SecretName[]) =>
    names.filter((n) => own.includes(n)).map((n) => <SecretField key={n} maps={maps} name={n} readOnly={readOnly} />);

  if (provider.edit?.removed)
    return (
      <MapsBlock title={title}>
        <p>{t("maps.gone")}</p>
        {!readOnly && (
          <Button
            small
            onClick={() => {
              maps.restore(provider);
            }}
          >
            {t("maps.keep")}
          </Button>
        )}
      </MapsBlock>
    );
  const remove = () => {
    if (provider.edit?.added) maps.remove(provider);
    else setAsking(true);
  };
  const action = !readOnly && (
    <Button small danger={!provider.edit?.added} className="mp-del" onClick={remove}>
      {t(provider.edit?.added ? "maps.drop" : "maps.remove")}
    </Button>
  );
  const ask = asking && (
    <Confirm
      title={t("maps.removeAsk", { x: title })}
      action={t("maps.remove")}
      danger
      count={1}
      countText={t("maps.count")}
      onConfirm={() => {
        maps.remove(provider);
      }}
      onClose={() => {
        setAsking(false);
      }}
    >
      <p>{t("maps.removeLost")}</p>
      <p>{t("maps.removeThen")}</p>
    </Confirm>
  );
  if (!isSupported(provider))
    return (
      <>
        <MapsBlock title={title} action={action}>
          <p>{t("maps.alien", { x: maps.labelOf(provider.id) })}</p>
          <p className="sub">{t("maps.alien.then")}</p>
        </MapsBlock>
        {ask}
      </>
    );
  // Умолчание — пустая строка: без адреса клиент ищет обычным поиском OpenStreetMap
  const free = (path: string) => defaultAt(provider.schema, path) === "";
  return (
    <>
      <MapsBlock title={title} action={action} lit={lit === "main"}>
        <EnabledField {...of} />
        <div className="g g-form">
          <TextField {...of} name="name" label="maps.name" hint={t("maps.name.help")} />
          {keys(main)}
          <TextField {...of} name="tileUrl" label="maps.tiles" hint={t("maps.tiles.help")} wide />
        </div>
      </MapsBlock>
      {has("layers") ? (
        LAYERS.filter((layer) => has(`layers.${layer}`)).map((layer, i) => (
          <MapsBlock
            key={layer}
            title={t("maps.layerTitle", { x: t(`maps.layer.${layer}`) })}
            lit={lit === "view" && i === 0}
          >
            <EnabledField {...of} at={`layers.${layer}.`} />
            <div className="g g-form">
              <TextField {...of} at={`layers.${layer}.`} name="name" label="maps.name" hint={t("maps.name.help")} />
            </div>
            <ViewFields {...of} at={`layers.${layer}.`} />
          </MapsBlock>
        ))
      ) : (
        <MapsBlock title={t("opt.card.zoom")} lit={lit === "view"}>
          <ViewFields {...of} />
        </MapsBlock>
      )}
      {(has("geocodingUrl") || has("suggestUrl")) && (
        <MapsBlock title={t("maps.search")} lit={lit === "search"}>
          <p className="sub mp-note">{t(free("geocodingUrl") ? "maps.search.free" : "maps.search.help")}</p>
          <div className="g g-form">
            {keys(search)}
            <TextField
              {...of}
              name="geocodingUrl"
              label="maps.geocodingUrl"
              hint={t(free("geocodingUrl") ? "maps.geocodingUrl.free" : "maps.geocodingUrl.help")}
              wide
            />
            <TextField
              {...of}
              name="suggestUrl"
              label="maps.suggestUrl"
              hint={t(free("suggestUrl") ? "maps.suggestUrl.free" : "maps.suggestUrl.help")}
              wide
            />
          </div>
        </MapsBlock>
      )}
      {ask}
    </>
  );
}
