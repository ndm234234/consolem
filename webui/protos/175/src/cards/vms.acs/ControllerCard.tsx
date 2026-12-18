import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useText } from "../../core/i18n/useText";
import { inFolders } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { canAddUnder } from "../../form/AddDialog";
import { ChildList } from "../../form/ChildList";
import { useNames } from "../../form/RefField";
import { openAddAcs } from "../../form/service/wizard";
import { ReadOnly, UnitCard } from "../../form/UnitCard";
import { useChildren } from "../../form/useChildren";
import { useUnitSchema } from "../../form/useUnitSchema";
import { FoldersSection } from "../../tree/FoldersSection";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { Icon } from "../../ui/Icon";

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
      <UnitCard
        unit={unit}
        schema={schema}
        title={t("acs.controller")}
        fields={["name", "path"]}
        labels={{ path: t("acs.address") }}
      >
        <p className="sub">{t("acs.nested")}</p>
      </UnitCard>
    );
  return (
    <>
      <UnitCard
        unit={unit}
        schema={schema}
        title={t("acs.tab.gen")}
        fields={["name", "vendor", "model", "ip"]}
        labels={{ ip: t("acs.ip") }}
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
      {inFolders(system, unit.kind) && (
        <Card title={t("cam.folders")}>
          <FoldersSection unit={unit} />
        </Card>
      )}
    </>
  );
}

const ELEMENTS = ["acfa_sensor", "acfa_lock", "acfa_fence"];
/** Подобъекты контроллера по видам. */
function Elements({ unit }: { unit: Unit }) {
  const t = useT();
  const text = useText();
  const system = useSystem();
  const { kinds } = system;
  const children = useChildren(unit.uid);
  const label = (code: string) => {
    const kind = kinds.get(code);
    if (code === unit.kind) return t("acs.controllers");
    const short = ELEMENTS.includes(code) ? kind?.label : kind?.labelPlural;
    return text(short) || text(kind?.label) || code;
  };
  // Сперва контроллеры; реле — среди объектов своего контроллера
  const codes = [unit.kind, ...ELEMENTS, ...(kinds.get(unit.kind)?.children ?? [])].filter(
    (code) => code !== "relay" && kinds.has(code),
  );
  return (
    <>
      {[...new Set(codes)].map((code) => (
        <ChildList
          key={code}
          title={label(code)}
          list={children && children.filter((u) => u.kind === code)}
          empty={t("acs.noKids")}
          action={
            code === unit.kind &&
            canAddUnder(system, unit.kind) && (
              <Button
                small
                className="btn-icon"
                aria-label={t("acs.add")}
                title={t("acs.add")}
                onClick={() => openAddAcs(unit.uid, unit.domainId ?? "")}
              >
                <Icon name="plus" />
              </Button>
            )
          }
        />
      ))}
      <p className="sub">{t("acs.about")}</p>
    </>
  );
}
