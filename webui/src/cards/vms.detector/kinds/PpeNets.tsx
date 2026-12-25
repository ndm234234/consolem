import { useId } from "react";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { isRecord } from "../../../core/draft/draft";
import { useT } from "../../../core/i18n/I18n";
import { Help, SwitchRow } from "../../../form/detectors/rows";
import { BrowseButton } from "../../../form/files/BrowseButton";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { serverOf } from "../MainFields";
import { FILES, NAMES, PROCESSORS, useClassName, useModels, type Model } from "../NeuralSection";
import { Select } from "./KindField";
import { useDevices } from "./Processor";
import { useFieldError, type Kind } from "./useKind";

/** До пяти файлов классификации; у первых четырёх есть «Сообщать, когда средство надето». */
const MAX = 5;
const INVERTS = 4;
interface Slot {
  file: string;
  invert?: boolean;
}
interface Nets {
  segmentation?: string | null;
  classification?: Slot[];
  standardInvert?: string;
  processor?: string;
}

/** Нейросети детектора средств защиты (профиль 1.23): файл сегментации, файлы классификации, процессор. */
export function PpeNets({ kind, unit, camera }: { kind: Kind; unit: Unit; camera: Unit | null }) {
  const t = useT();
  const ids = useId();
  const p = kind.prop("ppeNets");
  const server = serverOf(unit, camera);
  const own = p?.properties?.["segmentation"] !== undefined;
  const { data: models = [], refetch, isFetching } = useModels(server, p !== null && own);
  const { devices } = useDevices(unit, camera);
  const className = useClassName();
  const raw = kind.raw("ppeNets");
  const cur: Nets = isRecord(raw) ? raw : {};
  const slots = Array.isArray(cur.classification) ? cur.classification : [];
  const seg = typeof cur.segmentation === "string" ? cur.segmentation : "";
  const processor = cur.processor ?? "cpu";
  const modelOf = (file: string) => models.find((m) => m.path === file);
  // Сервер отказал бы: пустая строка файла, файл не работает на процессоре
  const problem = (() => {
    if (!p || !own) return null;
    const empty = slots.findIndex((s) => !s.file);
    if (empty >= 0) return t("det.k.ppe.empty", { n: empty + 1 });
    const misfit = [seg, ...slots.map((s) => s.file)]
      .map(modelOf)
      .find((m) => m?.processors && !m.processors.includes(processor));
    return misfit
      ? t("det.nn.only", {
          file: misfit.name,
          list: PROCESSORS.filter((x) => misfit.processors?.includes(x))
            .map((x) => NAMES[x])
            .join(", "),
        })
      : null;
  })();
  useFieldError(unit.uid, "ppeNets", problem);
  if (!p) return null;
  // Каждый ключ — своей правкой: чужая правка другого ключа на сервере остаётся
  const put = (patch: Partial<Nets>) => {
    for (const [k, v] of Object.entries(patch)) kind.set(`ppeNets.${k}`, v);
  };
  const setSlots = (next: Slot[]) => put({ classification: next });
  const has = (x: string) =>
    x === "cpu" || devices.length === 0 || devices.some((d) => d.id === x || d.id.startsWith(x));
  const standardInvert = kind.sub("ppeNets.standardInvert");
  if (!own)
    return (
      <>
        <p className="sub">{t("det.k.ppe.noFiles")}</p>
        {standardInvert && <Std kind={kind} />}
      </>
    );
  const pick = (id: string, label: string, file: string, empty: "std" | "pick", onPick: (f: string) => void) => (
    <div className="sp-inl">
      <select
        id={id}
        className="nn-sel"
        aria-label={label}
        value={file}
        disabled={!kind.open("ppeNets")}
        onChange={(e) => onPick(e.target.value)}
      >
        <option value="">{t(empty === "std" ? "det.nn.std" : "det.nn.pick")}</option>
        {models.map((m) => (
          <option key={m.path} value={m.path}>
            {[m.name, m.classes?.map(className).join(", ")].filter(Boolean).join(" — ")}
          </option>
        ))}
        {file && !modelOf(file) && <option value={file}>{file}</option>}
      </select>
      {kind.open("ppeNets") && (
        <BrowseButton mode="file" source={{ serverId: server }} start={file} type={FILES} onPick={onPick} />
      )}
    </div>
  );
  const gear = (m: Model | undefined) => m?.classes?.length && m.classes.every((c) => c === "helmet");
  return (
    <div>
      <div className="dw-f">
        <label htmlFor={`${ids}seg`}>{t("det.k.ppe.seg")}</label>
        {pick(`${ids}seg`, t("det.k.ppe.seg"), seg, "std", (f) => put({ segmentation: f || null }))}
        {gear(modelOf(seg)) && (
          <div className="nt part nn-err" role="status">
            {t("det.k.ppe.segNote")}
          </div>
        )}
        <Help>{t("det.k.ppe.segHelp")}</Help>
      </div>
      {slots.map((slot, i) => {
        const label = t("det.k.ppe.cls", { n: i + 1 });
        return (
          <div key={i} className="dw-f dk-slot">
            <label htmlFor={`${ids}c${i}`}>{label}</label>
            {pick(`${ids}c${i}`, label, slot.file, "pick", (f) =>
              setSlots(slots.map((s, j) => (j === i ? { ...s, file: f } : s))),
            )}
            {i < INVERTS && (
              <SwitchRow
                label={t("det.k.ppe.invert")}
                on={slot.invert === true}
                disabled={!kind.open("ppeNets")}
                onChange={(on) => setSlots(slots.map((s, j) => (j === i ? { ...s, invert: on } : s)))}
              />
            )}
            <Button small disabled={!kind.open("ppeNets")} onClick={() => setSlots(slots.filter((_, j) => j !== i))}>
              <Icon name="trash" size={14} />
              {t("det.k.ppe.remove")}
            </Button>
          </div>
        );
      })}
      <div className="dw-f">
        {slots.length < MAX ? (
          <>
            <Button small disabled={!kind.open("ppeNets")} onClick={() => setSlots([...slots, { file: "" }])}>
              <Icon name="plus" size={14} />
              {t("det.k.ppe.add")}
            </Button>
            <Help>{t("det.k.ppe.addHelp")}</Help>
          </>
        ) : (
          <p className="sub">{t("det.k.ppe.max", { n: MAX })}</p>
        )}
      </div>
      <div className="dw-f">
        <Button small busy={isFetching} onClick={() => void refetch()}>
          {t("det.k.ppe.refresh")}
        </Button>
        <Help>{t("det.k.ppe.found", { n: models.length })}</Help>
      </div>
      {standardInvert && <Std kind={kind} />}
      {kind.sub("ppeNets.processor") && (
        <div className="dw-f">
          <label htmlFor={`${ids}proc`}>{t("det.nn.proc")}</label>
          <select
            id={`${ids}proc`}
            value={processor}
            disabled={!kind.open("ppeNets")}
            onChange={(e) => put({ processor: e.target.value })}
          >
            {PROCESSORS.map((x) => (
              <option key={x} value={x} disabled={!has(x)}>
                {has(x) ? NAMES[x] : t("det.k.nn.absent", { name: NAMES[x] })}
              </option>
            ))}
          </select>
          <Help>{t("det.k.help.processor")}</Help>
        </div>
      )}
      {problem && (
        <div className="nt err nn-err" role="alert">
          {problem}
        </div>
      )}
    </div>
  );
}

function Std({ kind }: { kind: Kind }) {
  const t = useT();
  const p = kind.sub("ppeNets.standardInvert");
  return (
    p && (
      <Select
        kind={kind}
        path="ppeNets.standardInvert"
        p={p}
        label={t("det.k.ppe.std")}
        help={t("det.k.ppe.stdHelp")}
      />
    )
  );
}
