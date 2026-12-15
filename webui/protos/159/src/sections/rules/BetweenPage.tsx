import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useWord } from "../../core/i18n/useWord";
import { getScenarios, getScenariosStatus, putScenarios } from "../../core/api/gen/contract";
import type { Scenario, ScenarioDoc, ScenarioStatus } from "../../core/api/gen/contract.schemas";
import { ApiError } from "../../core/api/problem";
import { ifMatch } from "../../core/api/request";
import { scheduleDelete } from "../../core/deletion/deletion";
import { useDomainChoice, useDomains } from "../../core/domain/domain";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Button } from "../../ui/Button";
import { Confirm } from "../../ui/Confirm";
import { toast } from "../../ui/toasts";
import { Card, PageHead } from "./parts";
import { ScenarioForm } from "./ScenarioForm";
import { useUnits } from "./words";
import { useAsked } from "./work/create";

/** «Между камерами»: сценарии домена. Документ пишется целиком. */
export function BetweenPage() {
  const t = useT();
  const { kinds } = useSystem();
  const all = useDomains().data ?? [];
  const domains = all.filter((d) => kinds.get(d.kind)?.implements?.includes("vms.scenarios/1"));
  const choice = useDomainChoice();
  const [picked, setPicked] = useState<string | null>(null);
  const domain = domains.find((d) => d.uid === (picked ?? choice)) ?? domains[0];
  const doc = useQuery({
    queryKey: ["scenarios", domain?.uid],
    enabled: domain !== undefined,
    queryFn: () => getScenarios(domain?.uid ?? ""),
  });
  return (
    <>
      <PageHead title={t("rules.between")} sub={t("rules.between.sub")} />
      <div className="sc">
        {domains.length > 1 && (
          <div>
            <label htmlFor="rules-domain">{t("rules.between.domain")}</label>
            <select id="rules-domain" value={domain?.uid} onChange={(e) => setPicked(e.target.value)}>
              {domains.map((d) => (
                <option key={d.uid} value={d.uid}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
        )}
        {domain && doc.data ? (
          <Scenarios key={domain.uid} domainId={domain.uid} doc={doc.data} />
        ) : (
          <p className="sub">{t(doc.isError || !domains.length ? "common.nothing" : "common.loading")}</p>
        )}
      </div>
    </>
  );
}

interface Edit {
  /** Имя до правки; null — новый */
  was: string | null;
  row: Scenario;
  /** Документ, с которого начали: его версию сверит сервер */
  base: ScenarioDoc;
}
function Scenarios({ domainId, doc }: { domainId: string; doc: ScenarioDoc }) {
  const t = useT();
  const { can } = useSystem();
  const client = useQueryClient();
  const problemText = useProblemText();
  const status = useQuery({
    queryKey: ["scenarios", domainId, "status"],
    enabled: can("getScenariosStatus"),
    queryFn: async () => (await getScenariosStatus(domainId)).items,
  });
  const [edit, setEdit] = useState<Edit | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [conflict, setConflict] = useState<string[] | null>(null);
  const used = edit ? [...doc.items, edit.row] : doc.items;
  const ids = new Set(used.flatMap((x) => [x.when.deviceId, x.then.deviceId]).filter(Boolean));
  const units = useUnits([...ids].sort());
  const name = (uid: string) => units.get(uid)?.name ?? uid;
  const editable = can("putScenarios");

  const write = async (items: Scenario[], base: ScenarioDoc): Promise<boolean> => {
    try {
      await putScenarios(domainId, { items }, ifMatch(base.version));
      setConflict(null);
      return true;
    } catch (e) {
      const changed = e instanceof ApiError && e.problem?.code === "VERSION_MISMATCH";
      if (!changed) {
        toast(problemText(e));
        return false;
      }
      const fresh = await getScenarios(domainId);
      setConflict(changedNames(base.items, fresh.items));
      // Правка остаётся в форме: повтор пишет поверх нового документа, уже осознанно
      if (edit) setEdit({ ...edit, base: fresh });
      return false;
    } finally {
      await client.invalidateQueries({ queryKey: ["scenarios"] });
    }
  };
  const save = async () => {
    if (!edit) return;
    const { base, was, row } = edit;
    const known = base.items.some((x) => x.name === was);
    const items = known ? base.items.map((x) => (x.name === was ? row : x)) : [...base.items, row];
    if (await write(items, base)) {
      setEdit(null);
      toast(t("rules.between.saved"));
    }
  };
  const remove = async (gone: string) => {
    const fresh = client.getQueryData<ScenarioDoc>(["scenarios", domainId]) ?? doc;
    await write(
      fresh.items.filter((x) => x.name !== gone),
      fresh,
    );
  };
  const blank: Scenario = {
    name: "",
    when: { deviceId: "", kind: doc.kinds[0] ?? "" },
    then: { deviceId: "", action: "preset", n: 1 },
    enabled: true,
  };
  const add = () => setEdit({ was: null, row: blank, base: doc });
  // Начатую правку просьба не заменяет
  useAsked({ type: "between" }, () => {
    if (!edit && editable && doc.items.length < doc.maxItems) add();
  });
  return (
    <>
      {conflict && (
        <div className="nt" role="alert">
          {t("rules.between.conflict", { list: conflict.join(", ") || "—" })}
        </div>
      )}
      <Card title={t("rules.between.list")}>
        {doc.items.map((x) => (
          <div className="it" key={x.name}>
            <span>
              {x.name}
              <small>
                <What scenario={x} name={name} />
              </small>
            </span>
            <State scenario={x} status={status.data?.find((s) => s.name === x.name)} />
            {editable && (
              <>
                <Button small onClick={() => setEdit({ was: x.name, row: x, base: doc })}>
                  {t("rules.between.edit")}
                </Button>
                <Button small onClick={() => setRemoving(x.name)}>
                  {t("delete.action")}
                </Button>
              </>
            )}
          </div>
        ))}
        {!doc.items.length && <p className="sub">{t("rules.between.none")}</p>}
        {editable && doc.items.length < doc.maxItems && (
          <div className="rl-foot">
            <Button small onClick={add}>
              {t("rules.between.add")}
            </Button>
          </div>
        )}
      </Card>
      {edit && (
        <ScenarioForm
          key={edit.was}
          domainId={domainId}
          name={name}
          fresh={edit.was === null}
          row={edit.row}
          kinds={doc.kinds}
          onChange={(row) => setEdit({ ...edit, row })}
          onSave={() => void save()}
          onClose={() => setEdit(null)}
        />
      )}
      {removing !== null && (
        <Confirm
          danger
          title={t("rules.between.deleteTitle")}
          action={t("rules.deleteDo", { n: 1 })}
          count={1}
          onConfirm={() => scheduleDelete([`scenario:${removing}`], `«${removing}»`, () => void remove(removing))}
          onClose={() => setRemoving(null)}
        >
          <p>{t("rules.between.deleteText", { name: removing })}</p>
        </Confirm>
      )}
    </>
  );
}

/** Сценарии, которые изменил кто-то другой. */
function changedNames(was: Scenario[], now: Scenario[]): string[] {
  const text = new Map(was.map((x) => [x.name, JSON.stringify(x)]));
  return [
    ...now.filter((x) => text.get(x.name) !== JSON.stringify(x)).map((x) => x.name),
    ...[...text.keys()].filter((n) => !now.some((x) => x.name === n)),
  ];
}

function What({ scenario: { when, then }, name }: { scenario: Scenario; name: (uid: string) => string }) {
  const t = useT();
  const word = useWord();
  const act = t(`rules.between.act.${then.action}`, { n: (then.action === "preset" ? then.n : then.port) ?? 0 });
  return `${name(when.deviceId)} · ${word(`rules.detect.${when.kind}`, when.kind)} → ${name(then.deviceId)} · ${act}`;
}

function State({ scenario, status: s }: { scenario: Scenario; status: ScenarioStatus | undefined }) {
  const t = useT();
  if (scenario.enabled === false) return <span className="sub">{t("rules.between.off")}</span>;
  if (!s) return <span className="sub">{t("rules.between.noData")}</span>;
  if (s.phase === "refused")
    return <span className="bd off">{t("rules.between.refused", { reason: s.reason ?? "" })}</span>;
  return (
    <>
      <span className="bd">{t("rules.between.works")}</span>{" "}
      <span className="sub">{t("rules.between.stats", { asked: s.asked, ...s.outcomes })}</span>
    </>
  );
}
