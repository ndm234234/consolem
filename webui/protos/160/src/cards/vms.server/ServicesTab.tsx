import { useId } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { shown } from "../../core/draft/draft";
import { editUnit, useDrafts } from "../../core/draft/drafts";
import { useT } from "../../core/i18n/I18n";
import { useText } from "../../core/i18n/useText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Switch } from "../../form/Field";
import { asFields } from "../../form/schema";
import { serviceKinds } from "../../form/service/kinds";
import { openAddService } from "../../form/service/wizard";
import { UnitBadge } from "../../form/UnitBadge";
import { UnitRow } from "../../tree/UnitRow";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { ListCard } from "../../ui/ListCard";
import { useLocked } from "./Prop";
import { useServices } from "./useServices";

/** Вкладка «Службы». */
export function ServicesTab({ unit }: { unit: Unit }) {
  const t = useT();
  const text = useText();
  const { kinds } = useSystem();
  const services = useServices(unit);
  const label = (u: Unit) => text(kinds.get(u.kind)?.label);
  return (
    <>
      {asFields(kinds.get(unit.kind)?.schema).properties?.["selfDiag"] && <SelfDiag unit={unit} />}
      <ListCard
        name={`svc:${unit.uid}`}
        title={t("server.services")}
        items={services}
        keyOf={(u) => u.uid}
        text={(u) => [u.name, label(u)]}
        placeholder={t("server.findService")}
        empty={t("server.noServices")}
        row={(u) => (
          <UnitRow unit={u} sub={label(u)}>
            <UnitBadge unit={u} />
          </UnitRow>
        )}
        noun={(n) => t("server.noun.service", { n })}
        actions={<AddButton unit={unit} />}
        note={t("server.servicesNote")}
      />
    </>
  );
}

function AddButton({ unit }: { unit: Unit }) {
  const t = useT();
  const system = useSystem();
  if (!serviceKinds(system).length) return null;
  return (
    <Button
      small
      className="btn-icon"
      aria-label={t("server.addService")}
      title={t("server.addService")}
      onClick={() => openAddService(unit, true)}
    >
      <Icon name="plus" />
    </Button>
  );
}

interface Rule {
  id: string;
  name: string;
  when: string;
  action: string;
}
const PATH = ["properties", "selfDiag"];

/** Самодиагностика: выключатель и её правила, только просмотр. */
function SelfDiag({ unit }: { unit: Unit }) {
  const t = useT();
  const id = useId();
  const locked = useLocked();
  const draft = useDrafts((s) => s.drafts[unit.uid]);
  const on = shown(unit, draft, PATH) !== false;
  const rules = unit.properties["selfDiagRules"] as Rule[] | undefined;
  return (
    <section className="card">
      <div className="ch">{t("server.diag.title")}</div>
      <div className="cb">
        <div className="ln ln-sw">
          <div id={id}>{t("server.diag.on")}</div>
          <Switch on={on} labelId={id} disabled={locked} onChange={() => editUnit(unit, PATH, !on)} />
        </div>
        <p className="sub">{t("server.diag.what")}</p>
        {!on && (
          <div className="nt" role="status">
            {t("server.diag.off")}
          </div>
        )}
        {!!rules?.length && (
          <div className="lan-wrap">
            <table className="lan-tbl">
              <colgroup>
                <col style={{ width: 240 }} />
                <col />
                <col style={{ width: 264 }} />
              </colgroup>
              <thead>
                <tr>
                  <th>{t("server.diag.rule")}</th>
                  <th>{t("server.diag.when")}</th>
                  <th>{t("server.diag.action")}</th>
                </tr>
              </thead>
              <tbody>
                {rules.map((r) => (
                  <tr key={r.id}>
                    <td>{r.name}</td>
                    <td>{r.when}</td>
                    <td>{r.action}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
