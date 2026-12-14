import { useQueryClient } from "@tanstack/react-query";
import { runUnitAction } from "../../../core/api/gen/contract";
import type { OperationItemRequest, Unit } from "../../../core/api/gen/contract.schemas";
import { ApiError } from "../../../core/api/problem";
import { isRecord } from "../../../core/draft/draft";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { useText } from "../../../core/i18n/useText";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { allUnits } from "../../../core/units/lists";
import { unitQuery } from "../../../core/units/queries";
import { optionsOf } from "../../../form/detectors/family";
import { useTypeText } from "../../../form/detectors/useTypeText";
import type { Refusal } from "../../../form/detectors/wizard/plan";
import { asFields, solve, type FieldSchema } from "../../../form/schema";
import { useValueText } from "../../../form/useValueText";
import {
  copiedFields,
  copyTo,
  type Checks,
  type FileCheck,
  type ServerFacts,
  type Source,
  type Why,
} from "./detectorCopy";
import type { CopyStep } from "./useCopySteps";

/** Сколько получателей план читает сразу, как в старой (DAC_STEP) */
const STEP = 16;
/** Что получит одна камера: шаги операции и строки плана. */
export interface DetectorPart {
  items: OperationItemRequest[];
  steps: CopyStep[];
}
type Conflicts = Checks["conflicts"];

/** План копии детекторов камеры source: читает настройки детекторов, камеры и серверы получателей. */
export function useDetectorCopy(source: Unit, serverOf: (unit: Unit) => Unit | undefined) {
  const t = useT();
  const text = useText();
  const client = useQueryClient();
  const { kinds } = useSystem();
  const valueText = useValueText();
  const problemText = useProblemText();
  const typeText = useTypeText();

  const whyText = (w: Why) => ("text" in w ? w.text : t(`copy.det.why.${w.key}`, w.params));
  const refusalText = (r: Refusal) => {
    switch (r.code) {
      case "clash":
      case "clashAt": {
        const code = r.unit.properties["analyticsKind"];
        const name = typeof code === "string" ? typeText(r.unit, "analyticsKind") : r.unit.name;
        return r.code === "clash" ? t("det.wz.no.clash", { name }) : t("det.wz.no.clashAt", { name, camera: r.camera });
      }
      case "builtin":
        return t("det.wz.no.builtin", { name: r.unit.name });
      case "limit":
        return t("det.wz.no.limit", { n: r.max, max: r.max });
      default:
        return t(`det.wz.no.${r.code}`);
    }
  };
  /** Вид словами: встроенный — имя шаблона камеры, аналитика — её вид */
  const kindText = (d: Unit) => {
    const template = d.properties["template"];
    const option = d.properties["builtin"] === true && optionsOf(source).find((o) => o.template === template);
    return option ? option.name : typeText(d);
  };

  const facts = (server: Unit | undefined): ServerFacts | null => {
    if (!server) return null;
    const list = server.properties["computeDevices"];
    const devices = (Array.isArray(list) ? list.filter(isRecord) : []).map((d) => ({
      id: String(d["id"]),
      kind: String(d["kind"]),
    }));
    const os = server.properties["os"];
    return { uid: server.uid, name: server.name, os: typeof os === "string" ? os : "", devices };
  };

  return async (detectors: readonly Unit[], targets: readonly Unit[], alive: () => boolean) => {
    // Настройки источника — с сервера: в кэше может быть строка списка без них
    const fresh = (uid: string) => client.query({ ...unitQuery(uid), staleTime: 0 });
    const sources = await Promise.all(
      detectors.map(async (d): Promise<Source> => {
        const detector = await fresh(d.uid);
        const fields = solve(asFields(kinds.get(detector.kind)?.schema), detector.properties);
        return { detector, camera: source, streams: [], fields };
      }),
    );
    const streamsOf = (uid: string) => allUnits({ parentId: uid, implements: "vms.stream/1" });
    const withStream = sources.some((s) => copiedFields(s).includes("stream"));
    const own = withStream ? await streamsOf(source.uid) : [];
    for (const s of sources) s.streams = own;

    const files = new Map<string, Promise<FileCheck>>();
    const recognizers = new Map<string, Promise<string | undefined>>();
    const kind = detectors[0] ? kinds.get(detectors[0].kind) : undefined;
    const analytics: (FieldSchema & { "x-conflicts"?: Conflicts }) | undefined = asFields(kind?.schema).properties?.[
      "analyticsKind"
    ];
    const servers = targets.flatMap((c) => serverOf(c) ?? []);
    const checks: Checks = {
      // Один файл на одном сервере проверяется один раз на окно
      file: (server, path) => {
        const key = `${server.uid} ${path}`;
        const was = files.get(key);
        if (was) return was;
        const asked = runUnitAction(server.uid, "neural.checkModel", {
          idempotencyKey: crypto.randomUUID(),
          params: { path },
        }).then(
          (answer): FileCheck => {
            const result = "result" in answer && isRecord(answer.result) ? answer.result : {};
            const processors = result["processors"];
            return Array.isArray(processors) ? { processors: processors.map(String) } : {};
          },
          (error: unknown): FileCheck => ({
            error,
            notFound: error instanceof ApiError && error.problem?.params?.["reason"] === "notFound",
          }),
        );
        files.set(key, asked);
        return asked;
      },
      recognizerServer: (uid) => {
        const was = recognizers.get(uid);
        if (was) return was;
        const asked = fresh(uid).then(
          (u) => u.parentId ?? undefined,
          () => undefined,
        );
        recognizers.set(uid, asked);
        return asked;
      },
      valueText: (path, value) => {
        const [name = "", sub] = path.split(".");
        const field = sources[0]?.fields.properties?.[name];
        return valueText((sub ? field?.properties?.[sub] : field) ?? {}, value);
      },
      problemText,
      refusalText,
      conflicts: analytics?.["x-conflicts"],
      offline: servers,
    };

    const out = new Map<string, DetectorPart>();
    for (let i = 0; i < targets.length && alive(); i += STEP)
      await Promise.all(
        targets.slice(i, i + STEP).map(async (camera) => {
          const [detectorsHere, streams] = await Promise.all([
            camera.hasChildren === false ? [] : allUnits({ parentId: camera.uid, implements: "vms.detector/1" }),
            withStream ? streamsOf(camera.uid) : [],
          ]);
          const to = { camera, server: facts(serverOf(camera)), streams, detectors: detectorsHere };
          const part: DetectorPart = { items: [], steps: [] };
          for (const s of sources) {
            const r = await copyTo(s, to, checks);
            const label = t("copy.step.detector", { name: s.detector.name, kind: kindText(s.detector) });
            const after = noteOf(s);
            if (r.refuse) {
              part.steps.push({ text: label, after, skip: whyText(r.refuse) });
              continue;
            }
            if (r.create) part.items.push({ uid: camera.uid, createUnit: r.create });
            part.steps.push({ text: label, after, ...(r.also.length && { also: r.also.join(", ") }) });
            if (r.skip.length)
              part.steps.push({
                text: t("copy.det.cut", { name: s.detector.name }),
                after: "",
                cut: true,
                skip: r.skip.map((x) => `${labelOf(s, x.field)}: ${whyText(x.why)}`).join("; "),
              });
          }
          out.set(camera.uid, part);
        }),
      );
    return out;
  };

  function labelOf(s: Source, field: string) {
    return text(s.fields.properties?.[field]?.["x-label"]) || field;
  }
  /** «Перейдут настройки: …» и что зоны задают на каждой камере */
  function noteOf(s: Source) {
    const set = copiedFields(s).map(
      (f) => `${labelOf(s, f)}: ${shownValue(s.fields.properties?.[f] ?? {}, s.detector.properties[f])}`,
    );
    return [
      set.length ? t("copy.det.set", { list: set.join("; ") }) : t("copy.det.defaults"),
      t("copy.det.zones"),
    ].join(". ");
  }
  /** Значение словами; у словаря — его части: файл нейросети — именем файла */
  function shownValue(p: FieldSchema, value: unknown): string {
    if (!isRecord(value)) return valueText(p, value);
    return Object.entries(value)
      .filter(([, v]) => v !== undefined && v !== null)
      .map(([k, v]) => {
        const sub = p.properties?.[k] ?? {};
        if (sub.format === "server-file" && typeof v === "string") return v.split(/[\\/]/).at(-1) ?? v;
        const label = text(sub["x-label"]);
        return label ? `${label} ${valueText(sub, v)}` : valueText(sub, v);
      })
      .join(", ");
  }
}
