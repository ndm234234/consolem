import { useQueryClient } from "@tanstack/react-query";
import { runUnitAction } from "../../core/api/gen/contract";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { ApiError } from "../../core/api/problem";
import { isRecord } from "../../core/draft/draft";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { unitQuery } from "../../core/units/queries";
import type { FieldSchema } from "../schema";
import { useValueText } from "../useValueText";
import type { FieldChecks, FileCheck, ServerFacts, Why } from "./passField";
import { uuid } from "../../core/uuid";

/** Что известно о сервере: система и устройства для нейросети. */
export function factsOf(server: Unit | undefined): ServerFacts | null {
  if (!server) return null;
  const list = server.properties["computeDevices"];
  const devices = (Array.isArray(list) ? list.filter(isRecord) : []).map((d) => ({
    id: String(d["id"]),
    kind: String(d["kind"]),
  }));
  const os = server.properties["os"];
  return { uid: server.uid, name: server.name, os: typeof os === "string" ? os : "", devices };
}

/** Проверки полей на сервере получателя и причины словами. */
export function useFieldChecks() {
  const t = useT();
  const client = useQueryClient();
  const valueText = useValueText();
  const problemText = useProblemText();

  const whyText = (w: Why) => ("text" in w ? w.text : t(`copy.det.why.${w.key}`, w.params));
  /** Новые на каждый план: один файл на одном сервере и один распознаватель спрашивают один раз. field — схема поля. */
  const newChecks = (field: (name: string) => FieldSchema | undefined): FieldChecks => {
    const files = new Map<string, Promise<FileCheck>>();
    const recognizers = new Map<string, Promise<string | undefined>>();
    return {
      file: (server, path) => {
        const key = `${server.uid} ${path}`;
        const was = files.get(key);
        if (was) return was;
        const asked = runUnitAction(server.uid, "neural.checkModel", {
          idempotencyKey: uuid(),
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
        const asked = client.query({ ...unitQuery(uid), staleTime: 0 }).then(
          (u) => u.parentId ?? undefined,
          () => undefined,
        );
        recognizers.set(uid, asked);
        return asked;
      },
      valueText: (path, value) => {
        const [name = "", sub] = path.split(".");
        const p = field(name);
        return valueText((sub ? p?.properties?.[sub] : p) ?? {}, value);
      },
      problemText,
    };
  };
  return { whyText, newChecks };
}
