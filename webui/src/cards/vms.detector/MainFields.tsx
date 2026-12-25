import { useQuery } from "@tanstack/react-query";
import { FormattedMessage } from "react-intl";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { editUnit } from "../../core/draft/drafts";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import { gpuId } from "../../core/units/group";
import { unitQuery } from "../../core/units/queries";
import { Chips } from "../../form/Chips";
import { hasSensitivity } from "../../form/detectors/Conditions";
import type { Settings } from "../../form/detectors/family";
import { useTypeText } from "../../form/detectors/useTypeText";
import { Switch } from "../../form/Field";
import { NameField } from "../../form/NameField";
import { pick } from "../../form/FieldList";
import type { FieldSchema } from "../../form/schema";
import { serverLabels, useAlarmKinds } from "../../form/serverLabels";
import { Choice, Fixed, Input } from "../../form/storage/inputs";
import { useFieldText } from "../../form/useFieldText";

interface Props {
  unit: Unit;
  schema: FieldSchema;
  camera: Unit | null;
  settings: Settings;
  /** Все поля: поток, метки, тревоги. Иначе — имя, размещение, вид и чувствительность */
  full?: boolean;
  /** Под полями — где детектор считается */
  server?: boolean;
  noSensitivity?: boolean;
  /** Поток — в разделе «Поток и нагрузка» вида аналитики */
  noStream?: boolean;
}
/** Поля детектора: имя, размещение, вид, чувствительность. */
export function MainFields(props: Props) {
  const { unit, schema, camera, settings, full = false, server = !full, noSensitivity, noStream = false } = props;
  const t = useT();
  const system = useSystem();
  const type = useTypeText()(unit);
  const fieldText = useFieldText();
  const alarms = useAlarmKinds(system);
  const { builtin, values, option, streams, set, has, open } = settings;
  const kinds = schema.properties?.["detectorKind"] ?? {};
  // Встроенному детектору пределы задаёт камера; нет пределов — нет и поля
  const bare = option !== null && option.sensitivityMin === null;
  const sensitivity = !bare && has("sensitivity") && !(noSensitivity ?? hasSensitivity(settings));
  const list = (name: string) => (Array.isArray(values[name]) ? values[name].map(String) : []);
  const chips = (name: string, label: string, options: { id: string; label: string }[]) =>
    pick(schema, [name]).length > 0 && (
      <div data-field={name}>
        <label className="sub" style={{ display: "block", marginBlockStart: 10 }}>
          {label}
        </label>
        <Chips
          label={label}
          options={options}
          value={list(name)}
          disabled={!open(name)}
          onChange={(next) => editUnit(unit, ["properties", name], next)}
        />
      </div>
    );
  return (
    <>
      <div className="g">
        <NameField unit={unit} />
        <Fixed label="det.place" value={t(builtin ? "det.place.camera" : "det.place.server")} />
        {builtin || values["detectorKind"] === "other" ? (
          <Fixed label="det.type" value={values["detectorKind"] === "other" ? (option?.name ?? type) : type} />
        ) : (
          <Choice
            label="det.type"
            field="detectorKind"
            value={String(values["detectorKind"])}
            disabled={!open("detectorKind")}
            options={(kinds.enum ?? []).map((k) => ({ id: String(k), label: fieldText.value(kinds, String(k)) }))}
            onChange={(v) => set("detectorKind", v)}
          />
        )}
        {sensitivity && (
          <Input
            label="det.sens"
            field="sensitivity"
            value={values["sensitivity"] ?? ""}
            disabled={!open("sensitivity")}
            onChange={(v) => {
              const n = Number(v);
              if (Number.isFinite(n)) set("sensitivity", v === "" ? undefined : n);
            }}
          />
        )}
        {full && !noStream && !builtin && streams.length > 0 && (
          <Choice
            label="det.stream"
            field="stream"
            value={typeof values["stream"] === "string" ? values["stream"] : (streams[0]?.id ?? "")}
            disabled={!open("stream")}
            options={streams.map(({ id, name }) => ({ id, label: name }))}
            onChange={(v) => set("stream", v)}
          />
        )}
      </div>
      {sensitivity && option && (
        <p className="sub">{t("det.sensRange", { min: option.sensitivityMin, max: option.sensitivityMax })}</p>
      )}
      {full && (
        <>
          {!builtin && has("params") && (
            <div style={{ marginBlockStart: 10 }}>
              <Input
                label="det.paramsLine"
                field="params"
                value={values["params"] ?? ""}
                disabled={!open("params")}
                onChange={(v) => set("params", v)}
              />
            </div>
          )}
          {!builtin && chips("labels", t("det.labels"), serverLabels(system))}
          {chips("alarmKinds", t("det.alarms"), alarms)}
          <div className="ln ln-sw" data-field="enabled">
            <div id="detOn2">{t("det.enabled")}</div>
            <Switch
              on={values["enabled"] !== false}
              labelId="detOn2"
              disabled={!open("enabled")}
              onChange={() => set("enabled", values["enabled"] === false)}
            />
          </div>
        </>
      )}
      {server && !builtin && <ServerNote unit={unit} camera={camera} />}
    </>
  );
}

/** Где считается детектор. */
export function ServerNote({ unit, camera }: { unit: Unit; camera: Unit | null }) {
  const t = useT();
  const go = useNav((s) => s.go);
  const id = serverOf(unit, camera);
  const { data } = useQuery({ ...unitQuery(id ?? ""), enabled: id !== null });
  if (id === null) return <p className="sub">{t("det.noServer")}</p>;
  if (!data) return null;
  const gpu = (data.status?.observed?.["gpu"] as { model?: string } | null | undefined)?.model;
  return (
    <p className="sub">
      <FormattedMessage
        id={gpu ? "det.server" : "det.serverNoGpu"}
        values={{
          name: data.name,
          gpu: `${gpu ?? ""} →`,
          b: (p) => <b>{p}</b>,
          a: (p) => (
            <button
              type="button"
              className="lk"
              onClick={() => go({ app: "hw", node: gpuId(id), slice: "cam" }, { link: true })}
            >
              {p}
            </button>
          ),
        }}
      />
    </p>
  );
}

/** Сервер детектора: свой или сервер камеры. */
export function serverOf(unit: Unit, camera: Unit | null): string | null {
  const id = unit.properties["serverId"] ?? camera?.properties["serverId"];
  return typeof id === "string" && id !== "" ? id : null;
}
