import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { createAction } from "../../../core/api/action";
import { getUnit, runKindAction } from "../../../core/api/gen/contract";
import type {
  KindActionResult,
  Operation,
  ProblemError,
  UnitActionRequest,
  UnitKind,
} from "../../../core/api/gen/contract.schemas";
import { ApiError } from "../../../core/api/problem";
import { useDomainChoice, useDomains } from "../../../core/domain/domain";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { keep } from "../../../core/kept";
import { fullName, installOf } from "../../../core/kinds/packages";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { nav } from "../../../core/nav/nav";
import { pagePlace, parsePage } from "../../../core/nav/rulesPage";
import { resultOf } from "../../../core/ops/kindAction";
import { untilDone } from "../../../core/ops/queue";
import { ParamsForm } from "../../../form/ParamsForm";
import { asFields, defaults, entries } from "../../../form/schema";
import { useUploading } from "../../../form/upload";
import { useFieldText } from "../../../form/useFieldText";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { toast } from "../../../ui/toasts";
import { PACKS, PACKS_LIST, useInstallKind, usePacks } from "./packages";
import "./flow.css";

/** Система ставит один пакет; вид у неё один */
export function InstallDialog({ onClose }: { onClose: () => void }) {
  const kind = useInstallKind();
  return kind ? <Form kind={kind} onClose={onClose} /> : null;
}

const isBlank = (v: unknown) => v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length);
/** «fileId» и «/params/fileId» — одно поле. */
const pointed = (e: ProblemError): ProblemError =>
  e.field === undefined || e.field.startsWith("/") ? e : { ...e, field: `/${e.field}` };

function Form({ kind, onClose }: { kind: UnitKind; onClose: () => void }) {
  const t = useT();
  const client = useQueryClient();
  const system = useSystem();
  const problemText = useProblemText();
  const { label } = useFieldText();
  const uploading = useUploading();
  const choice = useDomainChoice();
  const domains = useDomains().data;
  const known = usePacks()?.packs;
  const action = installOf(kind);
  const schema = asFields(action?.params);
  const [params, setParams] = useState<Record<string, unknown>>(() => defaults(schema));
  const [errors, setErrors] = useState<readonly ProblemError[]>([]);
  const [refused, setRefused] = useState("");
  const [busy, setBusy] = useState(false);
  // Повтор после обрыва не поставит пакет второй раз
  const [call] = useState(() =>
    createAction<UnitActionRequest, KindActionResult | Operation>((body) =>
      runKindAction(kind.kind, action?.id ?? "", body),
    ),
  );
  // Окно закрыли, пока система ставит пакет: об итоге скажет уведомление, страницу не меняем
  const shown = useRef(true);
  useEffect(() => {
    shown.current = true;
    return () => {
      shown.current = false;
    };
  }, []);
  const lack = entries(schema).find(([name]) => schema.required?.includes(name) && isBlank(params[name]));
  const off = lack !== undefined || uploading;

  const nameOf = async ({ result }: KindActionResult) => {
    const uid = result["uid"];
    if (typeof uid !== "string") return null;
    try {
      return { name: fullName(system, await getUnit(uid)), was: known?.some((p) => p.unit.uid === uid) === true };
    } catch {
      return null;
    }
  };
  const start = async () => {
    if (busy || off) return;
    setBusy(true);
    setErrors([]);
    setRefused("");
    let answer: KindActionResult;
    try {
      answer = await resultOf(await call({ params }), untilDone);
    } catch (e) {
      setBusy(false);
      const problem = e instanceof ApiError ? e.problem : null;
      const at = (problem?.errors ?? (problem?.field ? [problem] : [])).map(pointed);
      const named = at.some((x) => entries(schema).some(([name]) => x.field?.includes(`/${name}`)));
      if (!shown.current) toast(t("work.pack.failed", { reason: problemText(at[0] ?? e) }));
      else if (named) setErrors(at);
      else setRefused(problemText(e));
      return;
    }
    // Пакет стоит: списки могут и не прочитаться, отказом это уже не назвать
    const made = await nameOf(answer);
    await Promise.all(["units", "ref", "names"].map((key) => client.invalidateQueries({ queryKey: [key] })));
    toast(made ? t(made.was ? "work.pack.same" : "work.pack.installed", { name: made.name }) : t("work.pack.done"));
    if (!shown.current) return;
    const { place, go } = nav.getState();
    if (place.app === "rules" && parsePage(place.option).type === "tasks") {
      // Новый пакет виден: прежний поиск его не прячет
      keep(`${PACKS_LIST}.q`, "");
      keep(`${PACKS_LIST}.page`, 1);
      go(pagePlace({ type: "tasks" }, PACKS));
    }
    onClose();
  };
  return (
    <Dialog
      firm
      title={t("work.pack.title")}
      onClose={onClose}
      onEnter={() => void start()}
      foot={
        <>
          <Button onClick={onClose}>{t(busy ? "common.close" : "common.cancel")}</Button>
          <Button primary busy={busy} disabled={off} onClick={() => void start()}>
            {t("work.pack.do")}
          </Button>
        </>
      }
    >
      <fieldset className="wk-launch wk-plain" disabled={busy}>
        <ParamsForm
          schema={schema}
          values={params}
          errors={errors}
          domainId={choice ?? domains?.[0]?.uid ?? null}
          onChange={(next) => {
            setParams(next);
            setErrors([]);
            setRefused("");
          }}
        />
      </fieldset>
      {refused && (
        <div className="nt err" role="alert">
          {refused}
        </div>
      )}
      <p className="sub" role="status">
        {busy
          ? t("work.pack.busy")
          : lack && !uploading
            ? t("work.pack.lack", { name: label(...lack) })
            : t("work.pack.hint")}
      </p>
    </Dialog>
  );
}
