import { useDeletions } from "../../../core/deletion/deletion";
import { useT } from "../../../core/i18n/I18n";
import { useKeptQuery } from "../../../core/kept";
import { hasAbility } from "../../../core/kinds/abilities";
import { packageKinds } from "../../../core/kinds/packages";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { useNames } from "../../../form/RefField";
import { asFields, entries, refOf, type Entry } from "../../../form/schema";
import { useFieldText } from "../../../form/useFieldText";
import { useValueText } from "../../../form/useValueText";
import { Button } from "../../../ui/Button";
import { matches } from "../../../ui/pages";
import { Pager } from "../../../ui/Pager";
import { SearchBox } from "../../../ui/SearchBox";
import { usePages } from "../../../ui/usePages";
import { Card } from "../parts";
import { openDialog } from "../view";
import { PACKS_LIST, type Pack, type usePacks } from "./packages";

// Версия — своя колонка, сумма — в подсказке имени
const OWN = ["version", "sha256"];
const NAMED = 3;

interface Props {
  of: NonNullable<ReturnType<typeof usePacks>>;
  /** Показать задания пакета */
  onTasks: (pack: Pack) => void;
}
/** Пакеты: у каждой версии своя строка. */
export function PacksTab({ of: { packs, failed, counted }, onTasks }: Props) {
  const t = useT();
  const system = useSystem();
  const { label } = useFieldText();
  const deletions = useDeletions();
  const [q, setQ] = useKeptQuery(PACKS_LIST);
  const more = useMoreFields();
  const all = packs ?? [];
  const cells = useCells(all, more);
  const found = all.filter((p) => matches(q.trim(), p.name, ...more.map((f) => cells(p, f))));
  const pages = usePages(found, PACKS_LIST);
  const canDelete = (kind: string) => system.can("deleteObjects") && hasAbility(system, kind, "delete");
  const anyDelete = packageKinds(system).some((k) => canDelete(k.kind));
  return (
    <Card title={t("work.packs")}>
      {packs === null ? (
        <p className="sub">{t(failed ? "work.pack.notRead" : "common.loading")}</p>
      ) : (
        <>
          <SearchBox
            value={q}
            placeholder={t("work.pack.find")}
            onChange={(next) => {
              setQ(next);
              pages.setPage(1);
            }}
          />
          <div className="pg-rows">
            {found.length ? (
              <table className="wk-tab">
                <thead>
                  <tr>
                    <th>{t("card.name")}</th>
                    <th>{t("work.pack.version")}</th>
                    {more.map((f) => (
                      <th key={f[0]}>{label(...f)}</th>
                    ))}
                    {counted && <th>{t("rules.work.tasks")}</th>}
                    {anyDelete && <th aria-label={t("rules.deleteDo")} />}
                  </tr>
                </thead>
                <tbody>
                  {pages.rows.map((p) => (
                    <tr key={p.unit.uid}>
                      <td title={nameTip(p)}>{p.unit.name}</td>
                      <td title={p.version}>{p.version || "—"}</td>
                      {more.map((f) => (
                        <td key={f[0]} title={cells(p, f)}>
                          {cells(p, f) || "—"}
                        </td>
                      ))}
                      {counted && (
                        <td title={p.tasks?.map((x) => x.name).join(", ")}>
                          {p.tasks?.length ? (
                            <button
                              type="button"
                              className="lk"
                              aria-label={t("work.pack.tasksOf", { name: p.name, n: p.tasks.length })}
                              onClick={() => onTasks(p)}
                            >
                              {p.tasks.length}
                            </button>
                          ) : p.tasks ? (
                            "—"
                          ) : (
                            "…"
                          )}
                        </td>
                      )}
                      {anyDelete && (
                        <td className="wk-act">
                          {canDelete(p.unit.kind) && (
                            <DeleteButton
                              pack={p}
                              counted={counted}
                              pending={deletions.some((d) => d.ids.includes(p.unit.uid))}
                            />
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="sub">{t(all.length ? "common.nothing" : "work.pack.none")}</p>
            )}
          </div>
          <Pager {...pages} emptied={all.length > pages.size} />
        </>
      )}
    </Card>
  );
}
function nameTip({ unit: { name, properties } }: Pack) {
  const sum = properties["sha256"];
  return typeof sum === "string" && sum ? `${name}\nsha256 ${sum}` : name;
}

/** Пока пакет запускает задание, его не удалить: подсказка называет задания. */
function DeleteButton({ pack, counted, pending }: { pack: Pack; counted: boolean; pending: boolean }) {
  const t = useT();
  if (pending) return <span className="sub">{t("rules.sch.deleting")}</span>;
  const held = pack.tasks?.map((x) => x.name) ?? [];
  const more = held.length > NAMED ? `, ${t("rules.andMore", { n: held.length - NAMED })}` : "";
  const why = held.length
    ? t("work.pack.held", { list: held.slice(0, NAMED).join(", ") + more })
    : counted && !pack.tasks
      ? t("work.pack.counting")
      : undefined;
  // Не disabled: до кнопки доходят клавишей Tab и узнают причину
  return (
    <Button
      small
      danger={!why}
      aria-disabled={why !== undefined || undefined}
      title={why}
      aria-label={t("work.pack.deleteOne", { name: pack.name })}
      onClick={() => {
        if (!why) openDialog({ type: "deletePack", uid: pack.unit.uid });
      }}
    >
      {t("rules.delete")}
    </Button>
  );
}

/** Что ещё система рассказала о пакете: например, среды, где он стоит. */
function useMoreFields(): readonly Entry[] {
  const fields = packageKinds(useSystem()).flatMap((k) => entries(asFields(k.schema)));
  return [...new Map(fields.filter(([name]) => !OWN.includes(name)))];
}
/** Значение поля словами: ссылки — именами объектов. */
function useCells(packs: readonly Pack[], fields: readonly Entry[]) {
  const valueText = useValueText();
  const uids = (p: Pack, [name]: Entry) => [p.unit.properties[name]].flat().filter((v) => typeof v === "string");
  const names = useNames([
    ...new Set(packs.flatMap((p) => fields.filter(([, s]) => refOf(s)).flatMap((f) => uids(p, f)))),
  ]);
  return (p: Pack, field: Entry): string => {
    const [name, schema] = field;
    if (refOf(schema))
      return uids(p, field)
        .map((uid) => names.get(uid) ?? uid)
        .join(", ");
    const value = p.unit.properties[name];
    return value === undefined || value === null ? "" : valueText(schema, value);
  };
}
