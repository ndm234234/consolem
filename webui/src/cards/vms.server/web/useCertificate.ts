import { workedIn, working } from "../../../core/draft/working";
import { isRecord } from "../../../core/draft/draft";
import { useEffect, useRef, useState } from "react";
import { runUnitAction } from "../../../core/api/gen/contract";
import type { Unit, WebCertificate } from "../../../core/api/gen/contract.schemas";
import { ApiError } from "../../../core/api/problem";
import { setOwnSteps } from "../../../core/draft/ownStep";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { textOf } from "../textOf";
import { useCertStep } from "./useWebText";
import { CERT, certificateOf, REMOVE, SET } from "./web";
import { uuid } from "../../../core/uuid";

export const PARTS = ["certificate", "privateKey"] as const;
export type Part = (typeof PARTS)[number];
export interface Source {
  name: string;
  /** PEM с этого компьютера или путь на сервере */
  text: string;
}
interface Files extends Partial<Record<Part, Source | undefined>> {
  onServer: boolean;
}
type Errors = Partial<Record<Part, string>>;

const paramsOf = ({ onServer, certificate, privateKey }: Files) =>
  onServer
    ? { certificatePath: certificate?.text, privateKeyPath: privateKey?.text }
    : { certificate: certificate?.text, privateKey: privateKey?.text, certificateName: certificate?.name };

/** Файлы, которые ждут «Применить». */
function filesOf(params: Record<string, unknown>): Files {
  const onServer = "certificatePath" in params;
  const source = (path: string, text: string, name: string): Source => {
    const value = textOf(params[onServer ? path : text]);
    return { text: value, name: onServer ? (value.split(/[\\/]/).at(-1) ?? "") : name };
  };
  const name = textOf(params["certificateName"]);
  return {
    onServer,
    certificate: source("certificatePath", "certificate", name),
    privateKey: source("privateKeyPath", "privateKey", textOf(params["privateKeyName"])),
  };
}

const subjectOf = (cert: unknown) => (isRecord(cert) && typeof cert["subject"] === "string" ? cert["subject"] : "—");

/**
 * Сертификат HTTPS: пара файлов, которую сервер проверил, ждёт «Применить» шагом черновика.
 * Ключ живёт только в памяти: шаг уходит отдельным запросом, мимо операции.
 */
export function useCertificate(unit: Unit, undone: number) {
  const t = useT();
  const errorsOf = useCertErrors();
  const step = useCertStep(unit.uid);
  // Пара не полная или не прошла проверку
  const [local, setLocal] = useState<Files | null>(null);
  const chosen = useRef<Files | null>(null);
  useEffect(() => {
    chosen.current = local;
    return () => {
      chosen.current = null;
    };
  }, [local]);
  // Где лежат файлы: выбор остаётся и после «Применить» — в это время может быть открыто окно «Обзор…»
  const [onServer, setOnServer] = useState(false);
  const [keyName, setKeyName] = useState("");
  const [checked, setChecked] = useState<{ info?: WebCertificate; errors?: Errors } | null>(null);
  // Блок отменили, план очистили или применили — выбранных файлов больше нет, а итог проверки в план не идёт
  const [seen, setSeen] = useState(undone);
  if (seen !== undone) {
    setSeen(undone);
    setLocal(null);
    setChecked(null);
    setOnServer(false);
  }
  const stored = certificateOf(unit);
  const dropping = step?.item.action === REMOVE;
  const planned = step && !dropping ? filesOf({ ...step.item.params, privateKeyName: keyName }) : null;
  const files = local ?? planned ?? { onServer };
  if (files.onServer !== onServer) setOnServer(files.onServer);
  const picked = files.certificate !== undefined || files.privateKey !== undefined;
  const plan = (action: string, params: Record<string, unknown>, result: string) =>
    setOwnSteps(unit.uid, CERT, [
      {
        item: { uid: unit.uid, action, params },
        alone: true,
        label: t("web.certPlan"),
        result,
        was: subjectOf(stored),
      },
    ]);

  const choose = async (next: Files) => {
    setOwnSteps(unit.uid, CERT, []);
    setLocal(next);
    setChecked(null);
    const { certificate, privateKey } = next;
    if (!certificate || !privateKey) return;
    setKeyName(privateKey.name);
    const params = paramsOf(next);
    const { at } = working.getState();
    try {
      const body = { idempotencyKey: uuid(), params: { ...params, check: true } };
      const answer = await runUnitAction(unit.uid, SET, body);
      const info = ("result" in answer ? answer.result : {}) as unknown as WebCertificate;
      // Пока сервер проверял, выбрали другие файлы или ушли с вкладки: этот итог уже не о них
      if (chosen.current !== next) return;
      setLocal(null);
      setChecked({ info });
      workedIn(at, () => plan(SET, params, `${info.subject} (${next.onServer ? certificate.text : certificate.name})`));
    } catch (e) {
      if (chosen.current === next) setChecked({ errors: errorsOf(e) });
    }
  };
  const errors: Errors = { ...checked?.errors };
  if (files.certificate && !files.privateKey) errors.privateKey = t("web.certNoKey");
  if (files.privateKey && !files.certificate) errors.certificate = t("web.certNoCert");
  return {
    files,
    /** Файлы выбраны, а в план не пошли */
    held: local !== null,
    dropping: dropping && !local,
    /** Сертификат сервера, пока его не меняют */
    stored: picked || dropping ? null : stored,
    info: picked ? (checked?.info ?? null) : dropping ? null : stored,
    errors,
    checking: !!local?.certificate && !!local.privateKey && checked === null,
    choose,
    clear: () => {
      setLocal(null);
      setChecked(null);
      setOnServer(false);
      if (stored) plan(REMOVE, {}, t("web.certToNone"));
      else setOwnSteps(unit.uid, CERT, []);
    },
  };
}

const PATHS = { "/params/certificatePath": "certificate", "/params/privateKeyPath": "privateKey" } as const;
const REASONS = ["notFound", "denied", "notFile"] as const;

/** Отказ проверки — под полем того файла, который не подошёл. */
function useCertErrors() {
  const t = useT();
  const problemText = useProblemText();
  return (error: unknown): Errors => {
    const problem = error instanceof ApiError ? error.problem : null;
    const { code, field } = problem ?? {};
    const other = t("web.certUnchecked", { reason: problemText(error) });
    const path = field && field in PATHS ? PATHS[field as keyof typeof PATHS] : null;
    if (path) {
      const reason = REASONS.find((r) => r === problem?.params?.["reason"]);
      return { [path]: reason ? t(`web.certWhy.${reason}`) : other };
    }
    if (code === "KEY_MISMATCH") return { privateKey: t("web.certWhy.mismatch") };
    const part = field === "/params/privateKey" ? "privateKey" : "certificate";
    if (code === "CERTIFICATE_INVALID")
      return { [part]: t(part === "certificate" ? "web.certWhy.cert" : "web.certWhy.key") };
    if (code === "CERTIFICATE_EXPIRED") return { certificate: t("web.certWhy.expired") };
    if (code === "DEVICE_OFFLINE") return { [part]: t("web.certWhy.offline") };
    return { [part]: other };
  };
}
