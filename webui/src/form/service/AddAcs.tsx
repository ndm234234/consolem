import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useId } from "react";
import { isRecord } from "../../core/draft/draft";
import { useT } from "../../core/i18n/I18n";
import { useDenialText } from "../../core/kinds/useDenialText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { asFields } from "../schema";
import { useNav } from "../../core/nav/nav";
import { firstUnitsQuery, NO_KINDS } from "../../core/units/lists";
import { unitQuery } from "../../core/units/queries";
import { useAcsMembers } from "./useAcsMembers";
import { toast } from "../../ui/toasts";
import { useProblemText } from "../../core/i18n/useProblemText";
import { useOffer } from "../AddDialog";
import { RefField } from "../RefField";
import { rightDenial } from "./acsScope";
import { RefMulti } from "./RefPick";
import { useAcsKinds } from "./acsKinds";
import { ObjectWindow, TextLine } from "./ObjectWindow";
import { useCreate } from "./useCreate";
import { dropObject, editObject, type ObjectDraft } from "./wizard";

/** Родителей больше — вместо списка поле с поиском по серверу */
const SHORT = 200;

/** Мастер «Добавить единицу СКУД»: что добавить, затем родитель, имя и адрес. */
export function AddAcs({ draft, onCancel }: { draft: ObjectDraft; onCancel: () => void }) {
  const t = useT();
  const problemText = useProblemText();
  const system = useSystem();
  const id = useId();
  const client = useQueryClient();
  const denialText = useDenialText();
  const go = useNav((s) => s.go);
  const { list, label, about, parents, kindText } = useAcsKinds();
  const { kind, domainId, values } = draft;
  const kinds = parents(kind);
  // Объект, на который у вошедшего нет права настройки СКУД, родителем не предлагают
  const found = useQuery(firstUnitsQuery({ kind: kinds.join(",") || NO_KINDS, domainId }, SHORT)).data?.filter(
    (u) => rightDenial(u) === undefined,
  );
  const from = useQuery(unitQuery(draft.at)).data;
  const own = from && kinds.includes(from.kind) && rightDenial(from) === undefined ? from : undefined;
  const parent = own ?? found?.[0];
  const options = [...(own && !found?.some((u) => u.uid === own.uid) ? [own] : []), ...(found ?? [])];
  const templates = useTemplates(parent?.uid ?? "", kind);
  // Что сервер разрешает создать под этим родителем
  const offer = useOffer(parent);
  const refused = offer.data?.find((x) => x.kind === kind && !x.allowed);
  const members = useAcsMembers(kind, parent?.uid ?? null);
  const name =
    draft.name ??
    (kind === "acfa_zone" || kind === "acfa_zonegroup"
      ? t(kind === "acfa_zone" ? "acs.newZone" : "acs.newGroup")
      : t("svc.newName", { label: label(kind).toLowerCase() }));
  // Адрес — у видов, где схема его объявила
  const addressed = asFields(system.kinds.get(kind)?.schema).properties?.["path"] !== undefined;
  const path = typeof values["path"] === "string" ? values["path"] : "";
  const model = (templates.find((x) => x.model === values["model"]) ?? templates[0])?.model;
  const { add, busy } = useCreate({
    isField: () => false,
    onCreated: (unit) => {
      if (unit) {
        toast(t("svc.added", { name: unit.name }));
        go({ app: "hw", node: unit.uid, tab: "gen" }, { link: true });
      }
      dropObject();
    },
  });
  // Другой родитель — другая система: считыватели и зоны прежней не подходят. Родителя без права не берут
  const chooseParent = async (uid: string) => {
    const next = uid ? await client.query(unitQuery(uid)) : undefined;
    const denial = next && rightDenial(next);
    if (denial) {
      toast(denialText(denial));
      return;
    }
    const rest = Object.entries(values).filter(([key]) => key !== "readers" && key !== "zones");
    editObject({ at: uid, values: Object.fromEntries(rest) });
  };
  const submit = () => {
    if (!parent) toast(t("acs.noParent"));
    else
      void add({
        kind,
        name: name.trim() || t("acs.newObject"),
        parentId: parent.uid,
        domainId: parent.domainId ?? domainId,
        properties: {
          ...(addressed && path.trim() && { path: path.trim() }),
          ...(model && { model }),
          ...(members && members.value(values).length > 0 && { [members.name]: members.value(values) }),
        },
      });
  };
  return (
    <ObjectWindow
      title={t("tree.menu.addAcs")}
      draft={draft}
      groups={[
        { id: "acs", label: t("acs.units"), kinds: list.map((k) => ({ kind: k, label: label(k), about: about(k) })) },
      ]}
      valuesOf={() => ({})}
      busy={busy}
      blocked={
        refused
          ? t("acs.refused", { reason: problemText({ code: refused.reason ?? "INTERNAL", params: refused.params }) })
          : false
      }
      onAdd={submit}
      onCancel={onCancel}
    >
      <div className="wsec">{t("svc.where")}</div>
      <div className="g">
        <div>
          <label htmlFor={id}>{t("acs.parent")}</label>
          {(found?.length ?? 0) > SHORT ? (
            <RefField
              id={id}
              schema={{ "x-ref": { kinds, scope: "domain" } }}
              value={parent ? [parent.uid] : []}
              multiple={false}
              bad={false}
              required
              self={{ uid: "", domainId }}
              onChange={([uid]) => void chooseParent(uid ?? "")}
            />
          ) : (
            <select id={id} value={parent?.uid ?? ""} onChange={(e) => void chooseParent(e.target.value)}>
              {found && !options.length && <option value="">{t("acs.noParents")}</option>}
              {options.map((u) => (
                <option key={u.uid} value={u.uid}>
                  {`${u.name} (${kindText(u.kind)})`}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>
      <div className="wsec">{t("svc.params", { label: label(kind) })}</div>
      <div className="g">
        <TextLine label={t("card.name")} value={name} onChange={(v) => editObject({ name: v })} />
        {addressed && (
          <TextLine
            label={t("acs.address")}
            value={path}
            onChange={(v) => editObject({ values: { ...values, path: v } })}
          />
        )}
        {members && (
          <RefMulti
            label={members.label}
            value={members.value(values)}
            list={members.list}
            max={members.max}
            onChange={(next) => editObject({ values: { ...values, [members.name]: next } })}
          />
        )}
        {templates.length > 0 && (
          <div>
            <label htmlFor={`${id}t`}>{t("acs.template")}</label>
            <select
              id={`${id}t`}
              value={model}
              onChange={(e) => editObject({ values: { ...values, model: e.target.value } })}
            >
              {templates.map((x) => (
                <option key={x.model} value={x.model}>
                  {x.name ?? x.model}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
    </ObjectWindow>
  );
}

interface Template {
  model: string;
  name?: string;
}
/** Шаблоны единиц вида: их знает контроллер, ближайший вверх от родителя. */
function useTemplates(uid: string, kind: string): Template[] {
  const { data } = useQuery({
    queryKey: ["unit", uid, "templates"],
    enabled: uid !== "",
    queryFn: async ({ client }) => {
      let id: string | null = uid;
      while (id !== null) {
        const { properties, parentId }: { properties: Record<string, unknown>; parentId?: string | null } =
          await client.query(unitQuery(id));
        const own = properties["unitOptions"];
        if (Array.isArray(own)) return own as unknown[];
        id = parentId ?? null;
      }
      return [];
    },
  });
  return (data ?? []).flatMap((x) =>
    isRecord(x) && x["type"] === kind && typeof x["model"] === "string"
      ? [{ model: x["model"], ...(typeof x["name"] === "string" && { name: x["name"] }) }]
      : [],
  );
}
