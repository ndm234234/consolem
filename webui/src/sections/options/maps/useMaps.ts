import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createOperation, getUnit, patchUnit } from "../../../core/api/gen/contract";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { ApiError } from "../../../core/api/problem";
import { ifMatch } from "../../../core/api/request";
import { isRecord } from "../../../core/draft/draft";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { unitKey } from "../../../core/units/queries";
import { uuid } from "../../../core/uuid";
import type { FieldSchema } from "../../../form/schema";
import { toast } from "../../../ui/toasts";
import { useDomainSchema } from "../useSettings";
import { dropDraft, isEdited, setDraft, useDrafts } from "./draft";
import {
  changedPaths,
  errorsOf,
  isLayer,
  isSecret,
  knownProviders,
  LAYERS,
  liveDraft,
  NO_DRAFT,
  patchOf,
  pathsOf,
  PROVIDERS,
  placeOf,
  schemaAt,
  secretsOf,
  textOf,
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
const savedOf = (domain: Unit) => {
  const saved = domain.properties["mapProviders"];
  return isRecord(saved) ? saved : {};
};
/** Есть ли у домена непримененные правки карт. */
export function useIsEdited() {
  const drafts = useDrafts();
  const known = knownProviders(useDomainSchema());
  return (domain: Unit) => isEdited(liveDraft(drafts[domain.uid] ?? NO_DRAFT, savedOf(domain), known));
}

/** Поставщики карт домена с правками. */
export function useMaps(domain: Unit) {
  const t = useT();
  const client = useQueryClient();
  const { can, feature } = useSystem();
  const problem = useProblemText();
  const schema = useDomainSchema();
  const saved = savedOf(domain);
  const known = knownProviders(schema);
  const draft = liveDraft(useDrafts()[domain.uid] ?? NO_DRAFT, saved, known);
  const labelOf = (id: ProviderId) => t(`opt.provider.${id}`);
  // Своего названия нет — клиент показывает подпись вида, у слоя — подпись слоя
  const withNames = (id: ProviderId, value: unknown) => {
    if (!isRecord(value)) return undefined;
    const { layers } = value;
    const named = LAYERS.map((layer) => {
      const own = isRecord(layers) ? layers[layer] : undefined;
      return [layer, { name: t(`maps.layerName.${layer}`), ...(isRecord(own) && own) }];
    });
    return { name: labelOf(id), ...value, ...(id === "google" && { layers: Object.fromEntries(named) as unknown }) };
  };
  const provider = (id: ProviderId): Provider => {
    const own = schema.properties?.["mapProviders"]?.properties?.[id];
    return { id, schema: own, saved: withNames(id, saved[id]), edit: draft.providers[id] };
  };
  const nameOf = (p: Provider) => textOf({ ...p, edit: undefined }, "name") || labelOf(p.id);
  // Сохранённого поставщика видно и тогда, когда система его больше не объявляет
  const providers = PROVIDERS.filter((id) => isRecord(saved[id]) || (known.includes(id) && draft.providers[id]?.added))
    .map(provider)
    // Место строки — по сохранённому имени: пока человек печатает, она не прыгает
    .toSorted((a, b) => nameOf(a).localeCompare(nameOf(b)));
  const keysOf = (id: ProviderId) => secretsOf(id).filter((name) => schema.properties?.[name]);
  /** Предел ключа, если набранный длиннее: сохранённый ключ консоль не покажет, и ошибку увидеть можно только сейчас. */
  const overLimit = (name: SecretName) => {
    const max = schema.properties?.[name]?.maxLength;
    return max !== undefined && (draft.secrets[name]?.length ?? 0) > max ? max : null;
  };
  const isBroken = (p: Provider) =>
    errorsOf(p).length > 0 || (!p.edit?.removed && keysOf(p.id).some((name) => overLimit(name) !== null));

  const apply = useMutation({
    mutationFn: async () => {
      const properties = patchOf(providers, draft.secrets);
      if (!can("createOperation")) return patchUnit(domain.uid, { properties }, undefined, ifMatch(domain.version));
      // Шаг операции: правку видно в истории операций, и её можно отменить
      const op = await createOperation(
        {
          idempotencyKey: uuid(),
          items: [{ uid: domain.uid, patch: { properties } }],
          expectedVersions: { [domain.uid]: domain.version },
          wait: true,
        },
        feature("autoRules") ? { autoRules: true } : undefined,
      );
      const [item] = op.items;
      if (item?.state === "fail")
        throw new ApiError(422, {
          code: item.code ?? "VALIDATION_FAILED",
          message: "",
          ...(item.params && { params: item.params }),
          ...(item.params?.field !== undefined && { field: item.params.field }),
        });
      return getUnit(domain.uid);
    },
    onSuccess: (unit) => {
      client.setQueryData(unitKey(unit.uid), unit);
      client.setQueryData<Unit[]>(["units", "domains"], (list) => list?.map((u) => (u.uid === unit.uid ? unit : u)));
      dropDraft(unit.uid);
      toast(t("maps.applied", { x: unit.name }));
    },
    onError: () => client.invalidateQueries({ queryKey: ["units", "domains"] }),
  });

  const write = (next: Draft) => {
    apply.reset();
    setDraft(domain.uid, next);
  };
  const edit = (id: ProviderId, next: ProviderEdit | undefined, secrets: Draft["secrets"] = draft.secrets) => {
    const rest = without(draft.providers, [id]);
    write({ providers: next ? { ...rest, [id]: next } : rest, secrets });
  };
  const withoutKeys = (id: ProviderId) => without(draft.secrets, secretsOf(id));

  /** Сколько правок у поставщика: поля и ключи; добавление и удаление — одна, с полями и ключами вместе. */
  const countOf = (p: Provider) => {
    if (p.edit?.removed || p.edit?.added) return 1;
    return changedPaths(p).length + keysOf(p.id).filter((k) => k in draft.secrets).length;
  };
  const refusal = apply.error instanceof ApiError ? apply.error.problem : null;
  const at = refusal?.field ?? refusal?.params?.["field"];
  const place = typeof at === "string" ? placeOf(at, refusal?.params?.["reason"]) : null;
  const refused = place && providers.find((p) => p.id === place.id);
  const layer = place?.path.split(".")[1] ?? "";
  const where =
    refused &&
    [
      nameOf(refused),
      isLayer(layer) && t("maps.layerAt", { x: t(`maps.layer.${layer}`) }),
      isSecret(place.path) && t("maps.keyAt", { x: t(`maps.key.${place.path}`) }),
    ]
      .filter(Boolean)
      .join(", ");
  const why = apply.error ? problem(apply.error) : null;
  const old = oldProvider(domain, schema);

  return {
    providers,
    nameOf,
    labelOf,
    countOf,
    keysOf,
    apply,
    busy: apply.isPending,
    count: providers.reduce((n, p) => n + countOf(p), 0),
    broken: providers.filter(isBroken),
    isBroken,
    overLimit,
    /** Отказ сервера словами: у поля и в подвале */
    refusal: why === null ? null : { id: place?.id, path: place?.path, why, text: where ? `${where}: ${why}` : why },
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
        const own = path.split(".")[1] ?? "";
        return [path, isLayer(own) ? t(`maps.layerName.${own}`) : ""] as const;
      });
      edit(id, { added: true, values: { name: labelOf(id), ...Object.fromEntries(layers) } }, withoutKeys(id));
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
    reset: () => {
      apply.reset();
      dropDraft(domain.uid);
    },
  };
}
export type Maps = ReturnType<typeof useMaps>;
