import { useState, type ReactNode } from "react";
import { useT } from "../../../core/i18n/I18n";
import { Button } from "../../../ui/Button";
import { Confirm } from "../../../ui/Confirm";
import { defaultAt, isSupported, LAYERS, PROVIDER_KEYS, schemaAt, type Provider, type SecretName } from "./model";
import { EnabledField, SecretField, TextField, ViewFields } from "./ProviderFields";
import type { Maps } from "./useMaps";

interface Props {
  maps: Maps;
  provider: Provider;
  readOnly: boolean;
}
/** Настройки выбранного поставщика карт. */
export function ProviderForm({ maps, provider, readOnly }: Props) {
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
      <Card title={title}>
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
      </Card>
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
        <Card title={title} action={action}>
          <p>{t("maps.alien", { x: maps.labelOf(provider.id) })}</p>
          <p className="sub">{t("maps.alien.then")}</p>
        </Card>
        {ask}
      </>
    );
  // Умолчание — пустая строка: без адреса клиент ищет обычным поиском OpenStreetMap
  const free = (path: string) => defaultAt(provider.schema, path) === "";
  return (
    <>
      <Card title={title} action={action}>
        <EnabledField {...of} />
        <div className="g g-form">
          <TextField {...of} name="name" label="maps.name" hint={t("maps.name.help")} />
          {keys(main)}
          <TextField {...of} name="tileUrl" label="maps.tiles" hint={t("maps.tiles.help")} wide />
        </div>
      </Card>
      {has("layers") ? (
        LAYERS.filter((layer) => has(`layers.${layer}`)).map((layer) => (
          <Card key={layer} title={t("maps.layerTitle", { x: t(`maps.layer.${layer}`) })}>
            <EnabledField {...of} at={`layers.${layer}.`} />
            <div className="g g-form">
              <TextField {...of} at={`layers.${layer}.`} name="name" label="maps.name" hint={t("maps.name.help")} />
            </div>
            <ViewFields {...of} at={`layers.${layer}.`} />
          </Card>
        ))
      ) : (
        <Card title={t("opt.card.zoom")}>
          <ViewFields {...of} />
        </Card>
      )}
      {(has("geocodingUrl") || has("suggestUrl")) && (
        <Card title={t("maps.search")}>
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
        </Card>
      )}
      {ask}
    </>
  );
}

function Card({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <div className="card">
      <div className="ch">
        {title}
        {action}
      </div>
      <div className="cb">{children}</div>
    </div>
  );
}
