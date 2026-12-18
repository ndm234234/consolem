import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { inFolders } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { canAddUnder } from "../../form/AddDialog";
import { useNames } from "../../form/RefField";
import { rightDenial } from "../../form/service/acsScope";
import { openAddAcs } from "../../form/service/wizard";
import { ReadOnly, UnitCard } from "../../form/UnitCard";
import { useUnitSchema } from "../../form/useUnitSchema";
import { FoldersSection } from "../../tree/FoldersSection";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { Icon } from "../../ui/Icon";
import { AcsTable } from "../../form/acs/AcsTable";
import { Cameras } from "./Cameras";
import { useAcsRows } from "../../form/acs/useAcsRows";

/** Контроллер СКУД: корневой — с подключением, вложенный — с адресом. */
export function ControllerCard({ unit, tab }: { unit: Unit; tab: string }) {
  const t = useT();
  const system = useSystem();
  const schema = useUnitSchema(unit);
  const { mac, serverId } = unit.properties;
  const server = typeof serverId === "string" ? serverId : "";
  const names = useNames(server ? [server] : []);
  if (tab === "kids") return <Elements unit={unit} />;
  if (!schema) return null;
  if (unit.parentId !== null)
    return (
      <>
        <UnitCard
          unit={unit}
          schema={schema}
          title={t("acs.controller")}
          fields={["name", "path"]}
          labels={{ path: t("acs.address") }}
        >
          <p className="sub">{t("acs.nested")}</p>
        </UnitCard>
        <Cameras unit={unit} />
      </>
    );
  return (
    <>
      <UnitCard
        unit={unit}
        schema={schema}
        title={t("acs.tab.gen")}
        fields={["name", "vendor", "model", "ip", "port", "login", "password"]}
        labels={{ ip: t("acs.ip") }}
        hints={{ password: unit.secrets?.["password"] === true ? t("acs.password.saved") : undefined }}
        more={
          <>
            <ReadOnly label={t("acs.mac")} value={typeof mac === "string" && mac ? mac : "—"} />
            {schema.properties?.["serverId"] && (
              <div title={t("acs.server")}>
                <ReadOnly label={t("acs.serverName")} value={names.get(server) ?? "—"} />
              </div>
            )}
          </>
        }
      >
        {schema.properties?.["serverId"] && !server && <p className="sub">{t("acs.noServer")}</p>}
      </UnitCard>
      <Cameras unit={unit} />
      {inFolders(system, unit.kind) && (
        <Card title={t("cam.folders")}>
          <FoldersSection unit={unit} />
        </Card>
      )}
    </>
  );
}

/** Подобъекты контроллера: все уровни одной таблицей. */
function Elements({ unit }: { unit: Unit }) {
  const t = useT();
  const system = useSystem();
  const { rows, error } = useAcsRows(unit.domainId ?? "");
  const add = canAddUnder(system, unit.kind) && rightDenial(unit) === undefined;
  return (
    <>
      <AcsTable
        rows={rows?.filter((r) => r.up.includes(unit.uid))}
        owner={unit.uid}
        failed={error !== null}
        actions={
          add && (
            <Button small onClick={() => openAddAcs(unit.uid, unit.domainId ?? "")}>
              <Icon name="plus" /> {t("acs.add")}
            </Button>
          )
        }
      />
      <p className="sub">{t("acs.about")}</p>
    </>
  );
}
