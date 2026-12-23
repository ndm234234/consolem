import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { isWritable } from "../../core/kinds/abilities";
import { isPlugin } from "../../core/kinds/plugin";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import { nodePlace } from "../../core/nav/usualTab";
import { unitQuery } from "../../core/units/queries";
import { focusField } from "../../ui/fieldFocus";
import { asFields } from "../schema";
import { useFieldText } from "../useFieldText";
import { pluginHealth } from "./health";

/** Над карточкой плагина и объекта под ним: почему он не работает и что сделать. */
export function PluginNotes({ unit }: { unit: Unit }) {
  const system = useSystem();
  if (isPlugin(system, unit.kind)) return <Why unit={unit} />;
  // Под плагином стоят объекты его же модуля
  const ofModule = system.kinds.get(unit.kind)?.origin?.plugin !== undefined;
  return ofModule && unit.parentId !== null ? <Under uid={unit.parentId} /> : null;
}

function Note({ bad = false, text, children }: { bad?: boolean; text: string; children?: ReactNode }) {
  return (
    <div className={bad ? "nt err" : "nt"} role="status">
      {text} {children}
    </div>
  );
}
function LinkButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="lk lk-act" onClick={onClick}>
      {children}
    </button>
  );
}

function Why({ unit }: { unit: Unit }) {
  const t = useT();
  const { apps, can, kinds } = useSystem();
  const fieldText = useFieldText();
  const go = useNav((s) => s.go);
  const { data: server } = useQuery({ ...unitQuery(unit.parentId ?? ""), enabled: unit.parentId !== null });
  const { state, why, field } = pluginHealth(unit);
  if (state === "license")
    return (
      <Note bad text={t("plugin.why.license")}>
        {apps.some((a) => a.id === "sys") && can("listLicenses") && (
          <LinkButton onClick={() => go({ app: "sys", option: "lic" }, { link: true, domain: unit.domainId })}>
            {t("note.toLicenses")}
          </LinkButton>
        )}
      </Note>
    );
  if (state === "nodata")
    return (
      <Note
        text={
          server?.status?.link === "offline"
            ? t("plugin.why.server", { name: server.name })
            : why
              ? t("plugin.why.unknownText", { text: why })
              : t("plugin.why.unknown")
        }
      />
    );
  if (state !== "failed") return null;
  const schema = field === null ? undefined : asFields(kinds.get(unit.kind)?.schema).properties?.[field];
  return (
    <Note bad text={why ? t("plugin.why.failed", { text: why }) : t("plugin.why.silent")}>
      {field !== null && schema && can("patchUnit") && isWritable(unit, field) && (
        <LinkButton onClick={() => focusField(unit.uid, ["properties", field])}>
          {t("plugin.toField", { label: fieldText.label(field, schema) })}
        </LinkButton>
      )}
    </Note>
  );
}

/** Объект под плагином работает, только пока работает плагин: ближайший вверх по дереву. */
function Under({ uid }: { uid: string }) {
  const t = useT();
  const system = useSystem();
  const go = useNav((s) => s.go);
  const place = useNav((s) => s.place);
  const { data: above } = useQuery(unitQuery(uid));
  if (!above) return null;
  if (!isPlugin(system, above.kind)) return above.parentId === null ? null : <Under uid={above.parentId} />;
  const { state } = pluginHealth(above);
  if (state === "run" || state === "unsaid") return null;
  return (
    <Note bad={state === "failed" || state === "license"} text={t(`plugin.under.${state}`, { name: above.name })}>
      <LinkButton onClick={() => go(nodePlace(place, uid), { link: true })}>{t("plugin.open")}</LinkButton>
    </Note>
  );
}
