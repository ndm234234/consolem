import { useId } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { isRecord } from "../../../core/draft/draft";
import { useT } from "../../../core/i18n/I18n";
import { unitQuery } from "../../../core/units/queries";
import { Help, Section } from "../../../form/detectors/rows";
import { serverOf } from "../MainFields";
import type { Kind } from "./useKind";

/** Устройства сервера детектора: id и имя (computeDevices). */
export function useDevices(unit: Unit, camera: Unit | null) {
  const id = serverOf(unit, camera);
  const { data } = useQuery({ ...unitQuery(id ?? ""), enabled: id !== null });
  const list = data?.properties["computeDevices"];
  return {
    server: data ?? null,
    devices: (Array.isArray(list) ? list.filter(isRecord) : []).map((d) => ({
      id: String(d["id"]),
      name: typeof d["name"] === "string" ? d["name"] : String(d["id"]),
    })),
  };
}

interface Props {
  kind: Kind;
  unit: Unit;
  camera: Unit | null;
}
/** Устройство сервера, на котором считает нейросеть: список — в схеме объекта (enum processor). */
export function ProcessorField({ kind, unit, camera, mode = false }: Props & { mode?: boolean }) {
  const t = useT();
  const id = useId();
  const { devices } = useDevices(unit, camera);
  const p = kind.prop("processor");
  if (!p) return null;
  const known = (p.enum ?? []).map(String);
  const cur = String(kind.get("processor"));
  const name = (v: string) => devices.find((d) => d.id === v)?.name ?? v;
  return (
    <div className="dw-f" data-field="processor">
      <label htmlFor={id}>{t(mode ? "det.k.mode.device" : "det.k.processor")}</label>
      <select
        id={id}
        value={cur}
        disabled={!kind.open("processor")}
        onChange={(e) => kind.set("processor", e.target.value)}
      >
        {[...new Set([...known, cur])].map((v) => (
          <option key={v} value={v} disabled={!known.includes(v)}>
            {name(v)}
          </option>
        ))}
      </select>
      <Help>{t(mode ? "det.k.mode.help" : "det.k.help.processor")}</Help>
    </div>
  );
}

/** «Режим» мета-детектора (пробел F386). */
export function ModeSection(props: Props) {
  const t = useT();
  if (!props.kind.prop("processor")) return null;
  return (
    <Section title={t("det.k.mode")}>
      <ProcessorField {...props} mode />
    </Section>
  );
}
