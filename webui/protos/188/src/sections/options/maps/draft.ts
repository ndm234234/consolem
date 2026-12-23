import type { Unit } from "../../../core/api/gen/contract.schemas";
import { isRecord, same, samePath, valueAt } from "../../../core/draft/draft";
import type { Draft as UnitDraft } from "../../../core/draft/draft";
import { drafts, editUnit } from "../../../core/draft/drafts";
import type { useT } from "../../../core/i18n/I18n";
import { createStore } from "zustand/vanilla";
import type { FieldSchema } from "../../../form/schema";
import {
  draftFrom,
  editsOf,
  errorsOf,
  isSecret,
  knownProviders,
  LAYERS,
  liveDraft,
  MAP_PROVIDERS,
  NO_DRAFT,
  PROVIDERS,
  secretsOf,
  textOf,
  type Draft,
  type MapEdit,
  type Provider,
  type ProviderId,
  type SecretName,
} from "./model";

type T = ReturnType<typeof useT>;

/** Набранное в полях карт по доменам. Правки ждут в общем черновике, а здесь — то, чего в нём нет: негодное число, пробел
 * в конце слова, правки поставщика, которого решили удалить. */
export const typed = createStore<Readonly<Record<string, Draft | undefined>>>(() => ({}));
export const forgetTyped = () => typed.setState({}, true);

/** Правки карт в черновике домена. */
export const mapEdits = (draft: UnitDraft | undefined): readonly MapEdit[] =>
  (draft?.edits ?? []).filter(({ path }) => samePath(path.slice(0, 2), MAP_PROVIDERS) || isSecret(path[1] ?? ""));
const has = (list: readonly MapEdit[], { path, value }: MapEdit) =>
  list.some((e) => samePath(e.path, path) && same(e.value, value));

export const savedOf = (domain: Unit) => {
  const saved = domain.properties["mapProviders"];
  return isRecord(saved) ? saved : {};
};

/** Поставщики домена: сохранённые, поверх — набранное. */
export function providersOf(domain: Unit, schema: FieldSchema, draft: Draft, t: T): Provider[] {
  const saved = savedOf(domain);
  const known = knownProviders(schema);
  // Своего названия нет — клиент показывает подпись вида, у слоя — подпись слоя
  const withNames = (id: ProviderId, value: unknown) => {
    if (!isRecord(value)) return undefined;
    const { layers } = value;
    const named = LAYERS.map((layer) => {
      const own = isRecord(layers) ? layers[layer] : undefined;
      return [layer, { name: t(`maps.layerName.${layer}`), ...(isRecord(own) && own) }];
    });
    return {
      name: t(`opt.provider.${id}`),
      ...value,
      ...(id === "google" && { layers: Object.fromEntries(named) as unknown }),
    };
  };
  // Сохранённого поставщика видно и тогда, когда система его больше не объявляет
  return PROVIDERS.filter((id) => isRecord(saved[id]) || (known.includes(id) && draft.providers[id]?.added)).map(
    (id) => ({
      id,
      schema: schema.properties?.["mapProviders"]?.properties?.[id],
      saved: withNames(id, saved[id]),
      edit: draft.providers[id],
    }),
  );
}
export const keysOf = (schema: FieldSchema, id: ProviderId) =>
  secretsOf(id).filter((name) => schema.properties?.[name]);
/** Предел ключа, если набранный длиннее: сохранённый ключ консоль не покажет, и ошибку увидеть можно только сейчас. */
export function overLimit(schema: FieldSchema, draft: Draft, name: SecretName): number | null {
  const max = schema.properties?.[name]?.maxLength;
  return max !== undefined && (draft.secrets[name]?.length ?? 0) > max ? max : null;
}
const hasBadKey = (schema: FieldSchema, draft: Draft, p: Provider) =>
  !p.edit?.removed && keysOf(schema, p.id).some((name) => overLimit(schema, draft, name) !== null);
export const isBroken = (schema: FieldSchema, draft: Draft, p: Provider) =>
  errorsOf(p).length > 0 || hasBadKey(schema, draft, p);
/** Ошибка — в правках, а не в том, что уже лежит на сервере. */
export const hasBadEdit = (schema: FieldSchema, draft: Draft, p: Provider) =>
  (p.edit !== undefined && errorsOf(p).length > 0) || hasBadKey(schema, draft, p);
export const nameOf = (p: Provider, t: T) => textOf({ ...p, edit: undefined }, "name") || t(`opt.provider.${p.id}`);

/** Что стоит в полях: набранное, пока оно о тех же правках, что в общем черновике. Правки сбросили, применили или убрали
 * строку в плане — поля показывают то, что осталось. */
export function mapsDraft(domain: Unit, schema: FieldSchema, own: Draft | undefined, edits: readonly MapEdit[], t: T) {
  const live = (draft: Draft) => liveDraft(draft, savedOf(domain), knownProviders(schema));
  const now = live(own ?? NO_DRAFT);
  const said = editsOf(providersOf(domain, schema, now, t), now.secrets);
  const isSame = said.length === edits.length && said.every((e) => has(edits, e));
  return isSame ? now : live(draftFrom(edits));
}

/** Записать набранное: в поля — как есть, в общий черновик — готовые правки. */
export function writeMaps(domain: Unit, schema: FieldSchema, next: Draft, t: T) {
  typed.setState({ [domain.uid]: next });
  const now = mapEdits(drafts.getState().drafts[domain.uid]);
  const will = editsOf(providersOf(domain, schema, next, t), next.secrets);
  // Прежние правки, которых больше нет: поле снова как на сервере
  for (const { path } of now)
    if (!will.some((e) => samePath(e.path, path))) editUnit(domain, path, valueAt(domain, path));
  for (const e of will) if (!has(now, e)) editUnit(domain, e.path, e.value);
}
/** Другой администратор удалил поставщика: его правки из плана уходят, иначе сервер завёл бы его снова. */
export function orphans(domain: Unit, edits: readonly MapEdit[]): MapEdit[] {
  const saved = savedOf(domain);
  const isNew = (id: string) => edits.some((e) => e.path[2] === id && e.path.length === 3 && isRecord(e.value));
  return edits.filter(({ path: [, name = "", id] }) => {
    const owner = id ?? PROVIDERS.find((p) => secretsOf(p).some((s) => s === name)) ?? "";
    return !isRecord(saved[owner]) && !isNew(owner);
  });
}
