import { useStore } from "zustand";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { isRecord } from "../../../core/draft/draft";
import { useDrafts } from "../../../core/draft/drafts";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import type { FieldSchema } from "../../../form/schema";
import { useDomainSchema } from "../useSettings";
import { isBroken, keysOf, mapEdits, mapsDraft, nameOf, overLimit, providersOf, typed, writeMaps } from "./draft";
import {
  changedPaths,
  isLayer,
  isSecret,
  knownProviders,
  pathsOf,
  PROVIDERS,
  placeOf,
  schemaAt,
  secretsOf,
  withValue,
  type Draft,
  type Provider,
  type ProviderEdit,
  type ProviderId,
  type SecretName,
} from "./model";

const without = <T>(from: Readonly<Record<string, T>>, names: readonly string[]): Record<string, T> =>
  Object.fromEntries(Object.entries(from).filter(([name]) => !names.includes(name)));

/** Прежняя карта домена (`map`): клиент берёт её, пока у домена нет списка поставщиков. */
function oldProvider(domain: Unit, schema: FieldSchema) {
  const { map, mapProviders } = domain.properties;
  if (!isRecord(map) || isRecord(mapProviders)) return undefined;
  const id = map["provider"] ?? schemaAt(schema, "map.provider")?.default;
  return ([...PROVIDERS, "image"] as const).find((p) => p === id);
}

/** Поставщики карт домена с правками: они ждут в общем плане. */
export function useMaps(domain: Unit) {
  const t = useT();
  const problem = useProblemText();
  const schema = useDomainSchema();
  const own = useStore(typed, (s) => s[domain.uid]);
  const shared = useDrafts((s) => s.drafts[domain.uid]);
  const errors = useDrafts((s) => s.errors[domain.uid]);
  const draft = mapsDraft(domain, schema, own, mapEdits(shared), t);
  const known = knownProviders(schema);
  const named = (p: Provider) => nameOf(p, t);
  // Место строки — по сохранённому имени: пока человек печатает, она не прыгает
  const providers = providersOf(domain, schema, draft, t).toSorted((a, b) => named(a).localeCompare(named(b)));

  const write = (next: Draft) => writeMaps(domain, schema, next, t);
  const edit = (id: ProviderId, next: ProviderEdit | undefined, secrets: Draft["secrets"] = draft.secrets) => {
    const rest = without(draft.providers, [id]);
    write({ providers: next ? { ...rest, [id]: next } : rest, secrets });
  };
  const withoutKeys = (id: ProviderId) => without(draft.secrets, secretsOf(id));

  const refused = errors?.flatMap((e) => {
    const place = placeOf(e.field ?? "", e.params?.["reason"]);
    const at = place && providers.find((p) => p.id === place.id);
    if (!at) return [];
    const layer = place.path.split(".")[1] ?? "";
    const where = [
      named(at),
      isLayer(layer) && t("maps.layerAt", { x: t(`maps.layer.${layer}`) }),
      isSecret(place.path) && t("maps.keyAt", { x: t(`maps.key.${place.path}`) }),
    ]
      .filter(Boolean)
      .join(", ");
    const why = problem(e);
    return [{ ...place, why, text: `${where}: ${why}` }];
  })[0];
  const old = oldProvider(domain, schema);

  return {
    providers,
    nameOf: named,
    labelOf: (id: ProviderId) => t(`opt.provider.${id}`),
    /** Сколько правок у поставщика: поля и ключи; добавление и удаление — одна, с полями и ключами вместе. */
    countOf: (p: Provider) => {
      if (p.edit?.removed || p.edit?.added) return 1;
      return changedPaths(p).length + keysOf(schema, p.id).filter((k) => k in draft.secrets).length;
    },
    keysOf: (id: ProviderId) => keysOf(schema, id),
    isBroken: (p: Provider) => isBroken(schema, draft, p),
    overLimit: (name: SecretName) => overLimit(schema, draft, name),
    /** Отказ сервера словами: у поля и над формой */
    refusal: refused ?? null,
    /** Чью карту клиент показывает по прежней настройке */
    old: old && t(`opt.provider.${old}`),
    /** Чего ещё нет в списке */
    free: known.filter((id) => !providers.some((p) => p.id === id)),
    secrets: draft.secrets,
    hasSecret: (name: SecretName) => domain.secrets?.[name] === true,
    set: (p: Provider, path: string, value: string | boolean) => {
      edit(p.id, withValue(p, path, value));
    },
    /** Набранный ключ — без пробелов по краям; null — убрать сохранённый, пустой — оставить как есть */
    setSecret: (name: SecretName, value: string | null) => {
      const rest = without(draft.secrets, [name]);
      const next = value?.trim() ?? null;
      write({ ...draft, secrets: next === "" ? rest : { ...rest, [name]: next } });
    },
    add: (id: ProviderId) => {
      const names = pathsOf(schema.properties?.["mapProviders"]?.properties?.[id]).filter((path) =>
        path.endsWith(".name"),
      );
      const layers = names.map((path) => {
        const layer = path.split(".")[1] ?? "";
        return [path, isLayer(layer) ? t(`maps.layerName.${layer}`) : ""] as const;
      });
      const values = { name: t(`opt.provider.${id}`), ...Object.fromEntries(layers) };
      edit(id, { added: true, values }, withoutKeys(id));
    },
    /** Несохранённый поставщик пропадает сразу, сохранённый ждёт «Применить». Его правки ждут тоже: «Вернуть» их вернёт */
    remove: (p: Provider) => {
      if (p.edit?.added) edit(p.id, undefined, withoutKeys(p.id));
      else edit(p.id, { removed: true, values: p.edit?.values ?? {} });
    },
    restore: (p: Provider) => {
      const values = p.edit?.values ?? {};
      edit(p.id, Object.keys(values).length ? { values } : undefined);
    },
  };
}
export type Maps = ReturnType<typeof useMaps>;
