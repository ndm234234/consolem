import { useId } from "react";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import type { Settings } from "../../../form/detectors/family";
import { Help, Section } from "../../../form/detectors/rows";
import { useNoDecoder } from "../../../form/detectors/useNoDecoder";
import type { FieldSchema } from "../../../form/schema";
import { serverOf } from "../MainFields";
import { NeuralSection } from "../NeuralSection";
import { KindField } from "./KindField";
import { PpeNets } from "./PpeNets";
import { ProcessorField } from "./Processor";
import { ScanWindow } from "./ScanWindow";
import { KINDS } from "./table";
import type { Kind } from "./useKind";

interface Props {
  kind: Kind;
  unit: Unit;
  schema: FieldSchema;
  camera: Unit | null;
  settings: Settings;
}
/** Окно вида аналитики (пробел F388): маска, условия, нейросеть, сканирующее окно, показ и архив, поток и нагрузка. */
export function KindBody({ kind, unit, schema, camera, settings }: Props) {
  const t = useT();
  const streamId = useId();
  const server = serverOf(unit, camera);
  const noDecoder = useNoDecoder(server === null ? [] : [server], kind.prop("decoder") ?? undefined);
  const { streams } = settings;
  const stream = camera && settings.has("stream") && streams.length > 0 && (
    <div className="dw-f" data-field="stream">
      <label htmlFor={streamId}>{t("det.stream")}</label>
      <select
        id={streamId}
        value={typeof settings.values["stream"] === "string" ? settings.values["stream"] : (streams[0]?.id ?? "")}
        disabled={!settings.open("stream")}
        onChange={(e) => settings.set("stream", e.target.value)}
      >
        {streams.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
      <Help>{t("det.k.help.stream")}</Help>
    </div>
  );
  const table = KINDS[kind.key];
  if (!table) return null;
  const fields = (list: readonly string[]) =>
    list.map((f) => <KindField key={f} kind={kind} name={f} gone={f === "decoder" ? noDecoder : undefined} />);
  const has = (list: readonly string[]) => list.some((f) => kind.prop(f) && kind.shown(f));
  const pre = table.nn.filter((f) => f !== "processor" && f !== "ppeNets");
  // waterNeural выключен — нейросеть не работает, файла нет
  const off = table.nn.includes("waterNeural") && kind.get("waterNeural") !== true;
  const net = table.files && !off && kind.prop("neuralNet");
  const own = table.nn.includes("ppeNets") || table.nn.includes("processor");
  return (
    <>
      {table.mask && has(table.mask) && <Section title={t("det.k.sec.mask")}>{fields(table.mask)}</Section>}
      {has(table.when) && <Section title={t("det.conditions")}>{fields(table.when)}</Section>}
      {net ? (
        <>
          <NeuralSection
            unit={unit}
            schema={schema}
            camera={camera}
            settings={settings}
            name="neuralNet"
            pre={fields(pre)}
          />
          {kind.prop("neuralFilter") && (
            <NeuralSection unit={unit} schema={schema} camera={camera} settings={settings} name="neuralFilter" />
          )}
        </>
      ) : (
        (has(pre) || own) &&
        (kind.prop("ppeNets") || kind.prop("processor") || has(pre)) && (
          <Section title={t("det.neuralNet")}>
            {fields(pre)}
            {table.nn.includes("ppeNets") && <PpeNets kind={kind} unit={unit} camera={camera} />}
            {table.nn.includes("processor") && <ProcessorField kind={kind} unit={unit} camera={camera} />}
          </Section>
        )
      )}
      <ScanWindow kind={kind} unit={unit} camera={camera} />
      {has(table.show) && <Section title={t("det.k.sec.show")}>{fields(table.show)}</Section>}
      {(stream || has(table.load)) && (
        <Section title={t("det.k.sec.load")}>
          {stream}
          {fields(table.load)}
        </Section>
      )}
    </>
  );
}
