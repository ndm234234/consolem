import { useId, type ReactNode } from "react";
import { useT } from "../../../core/i18n/I18n";
import type { MessageKey } from "../../../core/i18n/languages";
import { Switch } from "../../../form/Field";
import { PasswordInput } from "../../../form/PasswordInput";
import { Grow } from "../../../ui/Grow";
import { defaultAt, errorAt, flagOf, schemaAt, textOf, zoomRange, type Provider, type SecretName } from "./model";
import type { Maps } from "./useMaps";

export interface Of {
  maps: Maps;
  provider: Provider;
  readOnly: boolean;
  /** Приставка пути: у слоя Google — «layers.map.» */
  at?: string;
}
/** Чего система не объявила, того в форме нет. */
const has = (p: Provider, path: string) => schemaAt(p.schema, path) !== undefined;

export function EnabledField({ maps, provider, readOnly, at = "" }: Of) {
  const t = useT();
  const id = useId();
  const path = `${at}enabled`;
  if (!has(provider, path)) return null;
  return (
    <div className="ln ln-sw">
      <div id={id}>{t("cam.enabled")}</div>
      <Switch
        on={flagOf(provider, path)}
        labelId={id}
        disabled={readOnly}
        onChange={() => {
          maps.set(provider, path, !flagOf(provider, path));
        }}
      />
    </div>
  );
}

function useErrorText() {
  const t = useT();
  return (p: Provider, path: string) => {
    const e = errorAt(p, path);
    if (!e) return null;
    if ("min" in e) return t(`maps.bad.${e.kind}`, { min: e.min, max: e.max });
    return t(`maps.bad.${e.kind}`);
  };
}

interface TextFieldProps extends Of {
  name: string;
  label: MessageKey;
  hint?: ReactNode;
  wide?: boolean;
}
export function TextField({ maps, provider, readOnly, at = "", name, label, hint, wide }: TextFieldProps) {
  const t = useT();
  const id = useId();
  const errorText = useErrorText();
  const path = `${at}${name}`;
  const schema = schemaAt(provider.schema, path);
  if (!schema) return null;
  const refused = maps.refusal?.id === provider.id && maps.refusal.path === path ? maps.refusal.why : null;
  const error = errorText(provider, path) ?? refused;
  const value = textOf(provider, path);
  const initial = defaultAt(provider.schema, path);
  const number = schema.type === "integer" || schema.type === "number";
  // Адрес можно вернуть к умолчанию: длинный адрес по памяти не наберут
  const back = !readOnly && !number && typeof initial === "string" && initial !== "" && value !== initial;
  return (
    <div className={wide ? "mp-wide" : undefined}>
      <label htmlFor={id}>{t(label)}</label>
      <input
        id={id}
        type="text"
        className={number ? "mp-num" : undefined}
        inputMode={number ? "decimal" : undefined}
        dir={initial !== undefined && !number ? "ltr" : undefined}
        maxLength={schema.maxLength}
        value={value}
        disabled={readOnly}
        aria-invalid={error !== null || undefined}
        aria-describedby={`${id}-hint`}
        onChange={(e) => {
          maps.set(provider, path, e.target.value);
        }}
      />
      <div id={`${id}-hint`} className={error === null ? "bk-hint" : "bk-hint bk-bad"}>
        {error ?? hint}
        {back && (
          <>
            {" "}
            <button
              type="button"
              className="lk lk-act"
              onClick={() => {
                maps.set(provider, path, initial);
              }}
            >
              {t("maps.urlBack")}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/** Масштаб — три числа, центр — два: широта и долгота. */
export function ViewFields(props: Of) {
  const t = useT();
  const { provider, at = "" } = props;
  // Умолчание системы — 0 и 0: оператор увидит океан, а не город
  const ocean = ["lat", "lon"].every((name) => Number(textOf(provider, `${at}center.${name}`)) === 0);
  const range = (name: string) => {
    const { min, max } = zoomRange(provider, `${at}${name}`);
    return t("tpl.range", { min, max });
  };
  return (
    <>
      <div className="g g-form mp-three">
        <TextField {...props} name="zoomMin" label="opt.zoomMin" hint={t("opt.zoom.help")} />
        <TextField {...props} name="zoomMax" label="opt.zoomMax" hint={range("zoomMax")} />
        <TextField {...props} name="zoomDefault" label="opt.zoom" hint={range("zoomDefault")} />
      </div>
      {has(provider, `${at}center`) && (
        <div className="g g-form mp-three">
          <TextField {...props} name="center.lat" label="maps.lat" hint={t("maps.lat.help")} />
          <TextField {...props} name="center.lon" label="maps.lon" hint={t("maps.lon.help")} />
        </div>
      )}
      {has(provider, `${at}center`) && <Grow>{ocean && <p className="sub mp-note">{t("maps.ocean")}</p>}</Grow>}
    </>
  );
}

export function SecretField({ maps, name, readOnly }: Pick<Of, "maps" | "readOnly"> & { name: SecretName }) {
  const t = useT();
  const id = useId();
  const typed = maps.secrets[name];
  const saved = maps.hasSecret(name);
  const max = maps.overLimit(name);
  const error = max === null ? maps.refusal?.path === name && maps.refusal.why : t("maps.bad.key", { max });
  const act = (label: MessageKey, run: () => void) =>
    !readOnly && (
      <>
        {" "}
        <button type="button" className="lk lk-act" onClick={run}>
          {t(label)}
        </button>
      </>
    );
  return (
    <div>
      <label htmlFor={id}>{t(`maps.key.${name}`)}</label>
      <PasswordInput
        id={id}
        className=""
        value={typed ?? ""}
        disabled={readOnly}
        placeholder={saved && typed !== null ? t("maps.keySet") : ""}
        describedBy={`${id}-hint`}
        invalid={!!error}
        onChange={(v) => {
          maps.setSecret(name, v);
        }}
      />
      <div id={`${id}-hint`} className={error ? "bk-hint bk-bad" : "bk-hint"}>
        {error || (typed === null ? t("maps.keyGone") : t(`maps.keyHint.${name}`))}
        {typed === null &&
          act("maps.keep", () => {
            maps.setSecret(name, "");
          })}
        {saved &&
          typed === undefined &&
          act("maps.keyClear", () => {
            maps.setSecret(name, null);
          })}
      </div>
    </div>
  );
}
