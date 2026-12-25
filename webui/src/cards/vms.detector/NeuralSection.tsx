import { useQuery } from "@tanstack/react-query";
import { useId, useState, type ReactNode } from "react";
import { useIntl } from "react-intl";
import { runUnitAction } from "../../core/api/gen/contract";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { editUnit, useDrafts } from "../../core/draft/drafts";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import type { Settings } from "../../form/detectors/family";
import { Help, Section } from "../../form/detectors/rows";
import { useFieldError } from "../../form/errorText";
import { Switch } from "../../form/Field";
import { BrowseButton } from "../../form/files/BrowseButton";
import { useNames } from "../../form/RefField";
import type { FieldSchema } from "../../form/schema";
import { useFieldText } from "../../form/useFieldText";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { serverOf } from "./MainFields";
import { NeuralPath } from "./NeuralPath";
import { NeuralProblem } from "./NeuralProblem";
import { useDevices } from "./kinds/Processor";
import { useFieldError as useOwnError } from "./kinds/useKind";
import { uuid } from "../../core/uuid";

/** Файл нейросети на сервере. */
export interface Model {
  path: string;
  name: string;
  size: number;
  modifiedAt: string;
  processors?: string[];
  classes?: string[];
  input?: string;
}
export function useModels(server: string | null, on: boolean) {
  const { kinds, can } = useSystem();
  const able = kinds.get("server")?.actions?.some((a) => a.id === "neural.listModels") === true;
  return useQuery({
    queryKey: ["neural.listModels", server],
    enabled: on && able && can("runUnitAction") && server !== null,
    // Сервер на Windows своих файлов не принимает: это его ответ, а не сбой
    retry: false,
    queryFn: async () => {
      const answer = await runUnitAction(server ?? "", "neural.listModels", {
        idempotencyKey: uuid(),
        params: {},
      });
      return "result" in answer ? ((answer.result as { items?: Model[] }).items ?? []) : [];
    },
  });
}

export const PROCESSORS = ["cpu", "gpu", "npu"] as const;
export const NAMES = { cpu: "CPU", gpu: "GPU NVIDIA", npu: "NPU Intel" } as const;
const INITIAL: Record<string, string> = { processor: "cpu", standard: "person" };
// Не путь: пункт списка «Указать путь вручную…»
const MANUAL = "@path";
export const FILES = { label: "det.nn.fileType", extensions: [".ann"] } as const;

interface Props {
  unit: Unit;
  schema: FieldSchema;
  camera: Unit | null;
  settings: Settings;
  /** Нейросеть или нейрофильтр; без него — как решает семейство: у трекера объектов нейрофильтр */
  name?: "neuralNet" | "neuralFilter";
  /** Поля вида до файла: «Нейросеть поз», «Искать мелкие объекты по частям кадра» */
  pre?: ReactNode;
}
const CLASSES = ["person", "car", "truck", "bus", "motorcycle", "fire", "smoke", "helmet"] as const;
const isClass = (c: string): c is (typeof CLASSES)[number] => CLASSES.some((x) => x === c);
/** Класс объектов файла нейросети словами: сервер отдаёт код. */
export function useClassName() {
  const t = useT();
  return (c: string) => (isClass(c) ? t(`det.k.cls.${c}`) : c);
}
/** Нейросеть или нейрофильтр детектора: стандартная или свой файл с сервера, процессор. */
export function NeuralSection({ unit, schema, camera, settings, name: asked, pre }: Props) {
  const t = useT();
  const fieldText = useFieldText();
  const ids = useId();
  const name = asked ?? (settings.family === "tracker" ? "neuralFilter" : "neuralNet");
  const filter = name === "neuralFilter";
  const section = schema.properties?.[name];
  const fields = section && !section["x-hidden"] ? section.properties : undefined;
  const { devices } = useDevices(unit, camera);
  const className = useClassName();
  const server = serverOf(unit, camera);
  const own = fields?.["file"] !== undefined;
  const edits = useDrafts((s) => s.drafts[unit.uid])?.edits ?? [];
  // Поля правятся по одному, а значение раздела — объект целиком
  const typed = edits.filter((e) => e.path[1] === name && e.path.length === 3).map((e) => [e.path[2], e.value]);
  const value = { ...(settings.values[name] ?? {}), ...Object.fromEntries(typed) } as {
    file?: string | null;
    standard?: string;
    enabled?: boolean;
  } & {
    processor?: string;
  };
  const on = !filter || value.enabled === true;
  const { data: models = [], refetch, isFetching } = useModels(server, own && on);
  const serverName = useNames(server === null ? [] : [server]).get(server ?? "") ?? "";
  const errorText = useFieldError();
  const bad = useDrafts((s) => s.errors[unit.uid])?.find((e) => e.field?.startsWith(`/properties/${name}`));
  const [manual, setManual] = useState(false);
  const file = value.file ?? "";
  const model = models.find((m) => m.path === file);
  const misfit = model?.processors?.includes(value.processor ?? "cpu") === false;
  const missing = filter && on && !file;
  // Сервер отказал бы: нейрофильтр без файла, файл не работает на процессоре
  const problem =
    !fields || !on
      ? null
      : missing
        ? t("det.k.nn.filterNoFile")
        : misfit
          ? t("det.nn.only", {
              file: model.name,
              list: PROCESSORS.filter((p) => model.processors?.includes(p))
                .map((p) => NAMES[p])
                .join(", "),
            })
          : null;
  useOwnError(unit.uid, name, problem);
  if (!fields) return null;
  const has = (p: string) =>
    p === "cpu" || devices.length === 0 || devices.some((d) => d.id === p || d.id.startsWith(p));
  const locked = !settings.open(name);
  const saved = unit.properties[name] as Record<string, unknown> | null | undefined;
  // Поля на сервере нет: вернуться к умолчанию — снять правку, а не записать его
  const set = (field: string, v: unknown) => {
    const initial = saved?.[field] === undefined && INITIAL[field] === v;
    editUnit(unit, ["properties", name, field], initial ? undefined : v);
  };
  const dir = models[0]?.path.slice(0, -(models[0].name.length + 1));
  const standard = fields["standard"] ?? {};
  const found = value.standard ?? "person";
  return (
    <Section title={t(filter ? "det.neuralFilter" : "det.neuralNet")}>
      {pre}
      {filter && (
        <div className="dw-f nn-sw" data-field={`${name}.enabled`}>
          <label className="dw-swl">
            <Switch on={on} labelId={`${ids}on`} disabled={locked} onChange={() => set("enabled", !on)} />
            <span id={`${ids}on`}>{t("det.nn.on")}</span>
          </label>
          <Help>{t("det.nn.filterHelp")}</Help>
        </div>
      )}
      {on && (
        <>
          <div className="dw-f">
            <label htmlFor={`${ids}file`}>{t(filter ? "det.nn.filterFile" : "det.nn.file")}</label>
            <div className="sp-inl">
              <select
                id={`${ids}file`}
                className="nn-sel"
                aria-invalid={missing || undefined}
                value={manual ? MANUAL : file}
                disabled={locked}
                onChange={({ target }) => {
                  setManual(target.value === MANUAL);
                  if (target.value !== MANUAL) set("file", target.value || null);
                }}
              >
                <option value="">{t(filter ? "det.nn.pick" : "det.nn.std")}</option>
                {own && (
                  <optgroup label={dir ? t("det.nn.groupIn", { dir }) : t("det.nn.group", { name: serverName })}>
                    {models.map((m) => (
                      <option key={m.path} value={m.path}>
                        {[m.name, m.classes?.map(className).join(", ")].filter(Boolean).join(" — ")}
                      </option>
                    ))}
                  </optgroup>
                )}
                {file && !model && <option value={file}>{file}</option>}
                {own && <option value={MANUAL}>{t("det.nn.manual")}</option>}
              </select>
              {own && !locked && (
                <BrowseButton
                  mode="file"
                  source={{ serverId: server }}
                  start={file}
                  type={FILES}
                  onPick={(path) => {
                    setManual(false);
                    set("file", path);
                  }}
                />
              )}
              {own && (
                <Button small busy={isFetching} onClick={() => void refetch()}>
                  {t("det.k.ppe.refresh")}
                </Button>
              )}
            </div>
            {manual && (
              <NeuralPath
                server={server}
                serverName={serverName}
                dir={dir}
                file={file}
                locked={locked}
                onChange={(path) => set("file", path || null)}
              />
            )}
            <p className="sub dw-help nn-scan" hidden={manual}>
              {own
                ? dir
                  ? t("det.nn.foundIn", { n: models.length, dir })
                  : t("det.nn.found", { n: models.length })
                : t("det.nn.linux")}
            </p>
          </div>
          {misfit && (
            <NeuralProblem
              file={model.name}
              works={PROCESSORS.filter((p) => model.processors?.includes(p)).map((p) => ({ id: p, name: NAMES[p] }))}
              onChoose={locked ? undefined : (p) => set("processor", p)}
            />
          )}
          {bad && !misfit && !missing && (
            <div className="nt err nn-err" role="alert">
              {errorText(bad)}
            </div>
          )}
          {missing && (
            <div className="nt err nn-err" role="alert">
              {t("det.k.nn.filterNoFile")}
            </div>
          )}
          {model && <ModelCard model={model} className={className} />}
          {!filter && !file && fields["standard"] && settings.values["analyticsKind"] !== "pose" && (
            <div className="dw-f">
              <label htmlFor={`${ids}what`}>{t("det.nn.what")}</label>
              <select
                id={`${ids}what`}
                value={found}
                disabled={locked}
                onChange={(e) => set("standard", e.target.value)}
              >
                {(standard.enum ?? []).map((k) => (
                  <option key={String(k)} value={String(k)}>
                    {fieldText.value(standard, String(k))}
                  </option>
                ))}
              </select>
              <Help>{t("det.nn.stdHelp")}</Help>
            </div>
          )}
          {fields["processor"] && (
            <div className="dw-f">
              <label htmlFor={`${ids}proc`}>{t("det.nn.proc")}</label>
              <select
                id={`${ids}proc`}
                value={PROCESSORS.find((p) => p === value.processor) ?? "cpu"}
                disabled={locked}
                onChange={(e) => set("processor", e.target.value)}
              >
                {PROCESSORS.map((p) => (
                  <option key={p} value={p} disabled={!has(p)}>
                    {has(p) ? NAMES[p] : t("det.k.nn.absent", { name: NAMES[p] })}
                  </option>
                ))}
              </select>
              <Help>{t("det.nn.procHelp")}</Help>
            </div>
          )}
        </>
      )}
    </Section>
  );
}

function ModelCard({ model, className }: { model: Model; className: (c: string) => string }) {
  const t = useT();
  const intl = useIntl();
  const { name, path, classes, processors, input } = model;
  const rows = [
    { id: "objects", label: t("det.nn.objects"), value: classes?.map(className).join(", ") },
    {
      id: "proc",
      label: t("det.nn.proc"),
      value: processors?.map((p) => NAMES[p as keyof typeof NAMES]).join(", "),
    },
    { id: "input", label: t("det.nn.input"), value: input?.replace("x", " × ") },
    {
      id: "file",
      label: t("det.nn.fileWord"),
      // Как в старой: целые мегабайты, не меньше одного
      value: `${t("files.mb", { n: intl.formatNumber(Math.max(1, Math.round(model.size / 1024 ** 2))) })} · ${intl.formatDate(model.modifiedAt, { dateStyle: "short" })}`,
    },
  ];
  return (
    <div className="nn-card">
      <div className="nn-card-h">
        <Icon name="file-text" />
        <b>{name}</b>
        <span className="sub">{path.slice(0, -(name.length + 1))}</span>
      </div>
      <dl className="nn-dl">
        {rows
          .filter((r) => r.value)
          .map((r) => (
            <div key={r.id} style={{ display: "contents" }}>
              <dt>{r.label}</dt>
              <dd>{r.value}</dd>
            </div>
          ))}
      </dl>
    </div>
  );
}
