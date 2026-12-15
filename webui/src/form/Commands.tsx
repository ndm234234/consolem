import { useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { createAction } from "../core/api/action";
import { runUnitAction } from "../core/api/gen/contract";
import type {
  ActionDescriptor,
  Operation,
  ProblemError,
  Unit,
  UnitActionRequest,
  UnitActionResult,
  UnitKind,
} from "../core/api/gen/contract.schemas";
import { ApiError } from "../core/api/problem";
import { track } from "../core/ops/queue";
import { useT } from "../core/i18n/I18n";
import { useProblemText } from "../core/i18n/useProblemText";
import { useText } from "../core/i18n/useText";
import { useSystem } from "../core/kinds/SystemProvider";
import { unitKey } from "../core/units/queries";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { toast } from "../ui/toasts";
import { ParamsForm } from "./ParamsForm";
import { asFields, defaults, entries } from "./schema";
import { useUploading } from "./upload";
import { useFieldText } from "./useFieldText";
import { useValueText } from "./useValueText";

/** Команды, которые дают объекту. Команды только для правил и команды вида сюда не входят. */
export const unitActions = (kind: UnitKind): ActionDescriptor[] =>
  (kind.actions ?? []).filter((a) => a["ruleOnly"] !== true && (a.scope ?? ["unit"]).includes("unit"));

interface CommandsProps {
  unit: Unit;
  kind: UnitKind;
  /** Команда, у которой свой блок */
  skip?: ActionDescriptor | undefined;
}
export function Commands({ unit, kind, skip }: CommandsProps) {
  const t = useT();
  const text = useText();
  const { can } = useSystem();
  const [asked, setAsked] = useState<ActionDescriptor | null>(null);
  const run = useRunAction(unit);
  const list = unitActions(kind).filter((a) => a !== skip);
  if (!list.length || !can("runUnitAction")) return null;
  return (
    <section className="card">
      <div className="ch">{t("card.commands")}</div>
      <div className="cb">
        <div className="hd-act" style={{ flexWrap: "wrap", gap: 6 }}>
          {list.map((a) => (
            <Button
              key={a.id}
              small
              onClick={() => {
                if (a.confirm || entries(asFields(a.params)).length) setAsked(a);
                else void run(a, {});
              }}
            >
              {text(a.label) || a.id}
              {a.execution === "longRunning" && <span className="sub">{` ${t("card.long")}`}</span>}
            </Button>
          ))}
        </div>
      </div>
      {asked && (
        <CommandDialog
          unit={unit}
          action={asked}
          run={run}
          onClose={() => {
            setAsked(null);
          }}
        />
      )}
    </section>
  );
}

type Run = (action: ActionDescriptor, params: Record<string, unknown>) => Promise<readonly ProblemError[] | null>;

/** Выполнить команду. null — принята; список — отказы по полям параметров. */
export function useRunAction(unit: Unit, words?: { done: string; failed: (reason: string) => string }): Run {
  const t = useT();
  const text = useText();
  const fieldText = useFieldText();
  const valueText = useValueText();
  const problemText = useProblemText();
  const client = useQueryClient();
  const { uid } = unit;
  return async (action, params) => {
    const name = text(action.label) || action.id;
    const call = createAction<UnitActionRequest, UnitActionResult | Operation>((body) =>
      runUnitAction(uid, action.id, body),
    );
    try {
      const answer = await call(action.params ? { params } : {});
      if ("result" in answer) {
        const schema = asFields(action.result);
        // «done: да» без слов в схеме — то же, что «выполнено»
        const said = Object.entries(answer.result).filter(
          ([key, v]) => v !== true || schema.properties?.[key]?.["x-label"],
        );
        const parts = said.map(([key, v]) => {
          const field = schema.properties?.[key] ?? {};
          return `${fieldText.label(key, field)}: ${valueText(field, v)}`;
        });
        toast(parts.length ? `${name}: ${parts.join(", ")}` : t("card.done", { name }));
        if (answer.unit) client.setQueryData(unitKey(uid), answer.unit);
      } else {
        const op = await track(name, answer);
        const failed = op.items.find((i) => i.state === "fail");
        if (failed) throw new ApiError(422, { code: failed.code ?? "VALIDATION_FAILED", message: "" });
        toast(words?.done ?? t("card.done", { name }));
      }
      void client.invalidateQueries({ queryKey: unitKey(uid) });
      return null;
    } catch (e) {
      const reason = problemText(e);
      toast(words?.failed(reason) ?? t("card.runFailed", { name, reason }));
      const problem = e instanceof ApiError ? e.problem : null;
      return problem?.errors ?? (problem?.field ? [problem] : []);
    }
  };
}

interface DialogProps {
  unit: Unit;
  action: ActionDescriptor;
  run: Run;
  /** Что уже в полях */
  start?: Record<string, unknown>;
  onClose: () => void;
  /** Под полями */
  children?: ReactNode;
}
export function CommandDialog({ unit, action, run, start: filled, onClose, children }: DialogProps) {
  const t = useT();
  const text = useText();
  const schema = asFields(action.params);
  const [values, setValues] = useState(() => ({ ...defaults(schema), ...filled }));
  const [errors, setErrors] = useState<readonly ProblemError[]>([]);
  const [count, setCount] = useState("");
  const [busy, setBusy] = useState(false);
  const uploading = useUploading();
  const locked = uploading || (action.confirm?.typeCount === true && count !== "1");
  const name = text(action.label) || action.id;
  const start = async () => {
    setBusy(true);
    const refused = await run(action, values);
    setBusy(false);
    if (refused === null) onClose();
    else setErrors(refused);
  };
  return (
    <Dialog
      title={`${name} — «${unit.name}»`}
      onClose={onClose}
      foot={
        <>
          <Button onClick={onClose}>{t("common.cancel")}</Button>
          <Button primary busy={busy} disabled={locked} onClick={() => void start()}>
            {entries(schema).length ? t("card.run") : name}
          </Button>
        </>
      }
    >
      <div className="g">
        <ParamsForm
          schema={schema}
          values={values}
          errors={errors}
          domainId={unit.domainId ?? null}
          onChange={setValues}
        />
      </div>
      {children}
      {action.confirm?.text && <p className="sub">{text(action.confirm.text)}</p>}
      {action.confirm?.typeCount && (
        <div className="confirm-count">
          <label>
            {t("card.typeCount", { n: 1 })}
            <input
              inputMode="numeric"
              value={count}
              onChange={(e) => {
                setCount(e.target.value.trim());
              }}
            />
          </label>
        </div>
      )}
    </Dialog>
  );
}
