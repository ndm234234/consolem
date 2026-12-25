import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useState } from "react";
import { createAction } from "../../../core/api/action";
import { runUnitAction } from "../../../core/api/gen/contract";
import type {
  Operation,
  Rule,
  RuleMessage,
  Unit,
  UnitActionRequest,
  UnitActionResult,
} from "../../../core/api/gen/contract.schemas";
import { ApiError } from "../../../core/api/problem";
import { track } from "../../../core/ops/queue";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { runsQuery } from "../../../core/units/lists";
import { unitActions } from "../../../form/Commands";
import { useFieldText } from "../../../form/useFieldText";
import { useValueText } from "../../../form/useValueText";
import { Button } from "../../../ui/Button";
import { Confirm } from "../../../ui/Confirm";
import { Icon } from "../../../ui/Icon";
import { toast } from "../../../ui/toasts";
import {
  fetchCliSession,
  interruptCliSession,
  isDemoMode,
  replyCliApproval,
  resumeCliSession,
  sendCliTurn,
  takeoverCliSession,
} from "../agt/api";
import { CliSessionView, type ResumeCliOpts } from "../agt/CliSessionView";
import "../agt/agt.css";
import { useFill } from "../editor/useExample";
import { Checks } from "../FireTrace";
import { modeOf } from "../model";
import { Card } from "../parts";
import { useAct, workFireQuery } from "../queries";
import { Retry, retryable } from "../Retry";
import { FireScheme } from "../scheme/FireScheme";
import { TraceLook } from "../scheme/Look";
import { useStamps } from "../stamps";
import { traceUnits, useTraceText, type TraceText } from "../useTraceText";
import { useView } from "../view";
import { useUnits, type RuleWords } from "../words";
import { RUN_ICON } from "./runLook";
import { traceOf, waitingOf, workOf, type Run } from "./runs";
import { TaskLine, TraceList, type CliStepInfo } from "./RunTrace";
import { showRun } from "./shownRun";
import { taskOf } from "./tasks";

const CANCEL = "cancel";

function childWorkMeta(u: Unit) {
  const hasCli = u.properties["has_cli"] === true;
  const workId =
    typeof u.properties["work_id"] === "string" && u.properties["work_id"]
      ? u.properties["work_id"]
      : u.uid.replace(/^job-work-/, "");
  const cliHint = [u.properties["cli_engine"], u.properties["cli_model"]]
    .filter((x): x is string => typeof x === "string" && x !== "")
    .join(" · ");
  const summary = typeof u.properties["summary"] === "string" ? u.properties["summary"] : "";
  const taskUid = typeof u.properties["kind"] === "string" ? u.properties["kind"] : "";
  return { hasCli, workId, cliHint, summary, taskUid };
}

interface Props {
  run: Run;
  name: string;
  state: string;
  scenario: Unit;
  rule: Rule | undefined;
  words: RuleWords;
  whyNoRetry: string | null;
}
/** Выбранный запуск: итог, с чем запустили, ход, отмена и просмотр CLI-шагов. */
export function RunCard({ run: listed, name, state, scenario, rule, words, whyNoRetry }: Props) {
  const t = useT();
  const { stamp } = useStamps();
  const { can } = useSystem();
  const [cliId, setCliId] = useState<string | null>(null);
  const { unit } = listed;
  // Журнал отдаёт последние записи: ход давнего запуска спрашивают отдельно, по его работе
  const ask = rule && unit && !listed.fire && listed.state !== "wait" && can("listRuleFires");
  const own = useQuery({ ...workFireQuery(rule?.id ?? "", listed.id), enabled: !!ask });
  const goingInitial = listed.state === "now" || listed.state === "wait";
  const childrenQuery = useQuery({
    ...runsQuery(unit ? [unit.kind] : [], { parentId: unit?.uid ?? "" }),
    enabled: !!unit,
    refetchOnMount: "always",
    refetchInterval: goingInitial ? 2_500 : false,
  });
  const run = { ...listed, fire: listed.fire ?? own.data ?? null };
  const { fire } = run;
  const units = useUnits(traceUnits(fire ? [fire] : []));
  const text = useTraceText(words, units, rule);
  const reason = unit && workOf(unit).reason;
  // О сбое сценария говорит сам ход; без хода причина — только здесь
  const why = reason && (!fire || run.state === "cancelled") ? text.message(reason) : "";
  const going = run.state === "now" || run.state === "wait";

  const cliByWorkUid = new Map<string, CliStepInfo>();
  const cliByTaskUid = new Map<string, CliStepInfo>();
  const summaryByWorkUid = new Map<string, string>();
  const summaryByTaskUid = new Map<string, string>();
  for (const child of childrenQuery.data ?? []) {
    const { hasCli, workId, cliHint, summary, taskUid } = childWorkMeta(child);
    if (hasCli) {
      const info: CliStepInfo = { workId, ...(cliHint ? { hint: cliHint } : {}) };
      cliByWorkUid.set(child.uid, info);
      if (taskUid) cliByTaskUid.set(taskUid, info);
    }
    if (summary) {
      summaryByWorkUid.set(child.uid, summary);
      if (taskUid) summaryByTaskUid.set(taskUid, summary);
    }
  }

  if (cliId !== null) {
    return <CliStepInlineView cliId={cliId} onBack={() => setCliId(null)} onSwitchCliId={setCliId} />;
  }

  return (
    <Card title={name}>
      <p className={`wk-sum wk-st ${run.state}`}>
        <Icon name={RUN_ICON[run.state]} /> <b>{state}</b>
        {fire && <span className="sub">{stamp(fire.at)}</span>}
      </p>
      {why && <p className="sub">{why}</p>}
      {unit && <Given unit={unit} scenario={scenario} />}
      {run.state === "wait" && <p>{t(waitWhy(rule))}</p>}
      {fire && <Checks checks={fire.checks.filter((c) => !c.ok)} text={text} />}
      {fire && run.state !== "wait" && (
        <Flow
          run={{ ...run, fire }}
          cliByWorkUid={cliByWorkUid}
          cliByTaskUid={cliByTaskUid}
          summaryByWorkUid={summaryByWorkUid}
          summaryByTaskUid={summaryByTaskUid}
          onOpenCli={setCliId}
          {...{ text, rule, words, name }}
        />
      )}
      {!fire && !own.isLoading && unit && run.state !== "wait" && (
        <Kept steps={childrenQuery.data} running={going} text={text} onOpenCli={setCliId} />
      )}
      {going && unit && <Stop run={run} unit={unit} name={name} />}
      {rule && fire && !fire.logOnly && fire.steps.some(retryable) && (
        <Retry rule={rule} fire={fire} text={text} whyNot={whyNoRetry} onDone={(f) => showRun(scenario.uid, f.id)} />
      )}
    </Card>
  );
}
function waitWhy(rule: Rule | undefined) {
  if (!rule) return "work.run.waits.noFlow";
  const mode = modeOf(rule);
  return mode === "work" ? "work.run.waits.queue" : (`work.run.waits.${mode}` as const);
}

function CliStepInlineView({
  cliId,
  onBack,
  onSwitchCliId,
}: {
  cliId: string;
  onBack: () => void;
  onSwitchCliId: (nextId: string) => void;
}) {
  const t = useT();
  const problemText = useProblemText();
  const queryClient = useQueryClient();
  const demo = isDemoMode();
  const queryKey = ["agt", "cli-session", cliId] as const;
  const cliQuery = useQuery({
    queryKey,
    queryFn: () => fetchCliSession(cliId),
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    retry: false,
    refetchInterval: (q) => {
      if (demo || !q.state.data) return false;
      const st = q.state.data.state;
      if (st === "running" || st === "interrupting") return 2_500;
      if (st !== "closed" && st !== "failed") return 5_000;
      return false;
    },
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey });
    if (!demo) {
      await queryClient.invalidateQueries({ queryKey: ["agt", "overview"] });
    }
  };

  const handleSendTurn = async (sessionId: string, text: string) => {
    await sendCliTurn(sessionId, text);
    await refresh();
  };

  const handleResume = async (sid: string, text: string, opts?: ResumeCliOpts): Promise<string> => {
    const res = await resumeCliSession(sid, text, opts);
    if (!demo) {
      const prev = cliQuery.data;
      queryClient.setQueryData(["agt", "cli-session", res.sessionId], {
        id: res.sessionId,
        name: prev?.name || `CLI · ${res.sessionId}`,
        role: prev?.role || "resumed",
        engine: prev?.engine || "",
        ...(prev?.source_label ? { source_label: prev.source_label } : {}),
        state: "running",
        auto: false,
        human: true,
        ...(prev?.work_uid ? { work_uid: prev.work_uid } : {}),
        can_resume: true,
        resumed_from: sid,
        usage: prev?.usage ?? [0, 0, 0],
        feed: [],
      });
    }
    onSwitchCliId(res.sessionId);
    void queryClient.invalidateQueries({ queryKey: ["agt", "cli-session", res.sessionId] });
    if (!demo) {
      void queryClient.invalidateQueries({ queryKey: ["agt", "overview"] });
    }
    return res.sessionId;
  };

  const handleInterrupt = async (sessionId: string) => {
    await interruptCliSession(sessionId);
    await refresh();
  };

  const handleTakeover = async (sessionId: string) => {
    await takeoverCliSession(sessionId);
    await refresh();
  };

  const handleApproval = async (sessionId: string, qid: string, allow: boolean) => {
    await replyCliApproval(sessionId, qid, allow);
    await refresh();
  };

  const backLabel = t("agt.run.backToRun");

  if (cliQuery.isPending) {
    return (
      <div className="agt-stack">
        <div className="agt-row">
          <button type="button" className="lk" onClick={onBack}>
            {backLabel}
          </button>
        </div>
        <Card title={cliId}>
          <p className="sub" aria-busy="true">
            {t("agt.cli.loading")}
          </p>
        </Card>
      </div>
    );
  }

  if (cliQuery.isError) {
    return (
      <div className="agt-stack">
        <div className="agt-row">
          <button type="button" className="lk" onClick={onBack}>
            {backLabel}
          </button>
        </div>
        <Card title={cliId}>
          <div className="nt err" role="alert">
            {t("agt.cli.loadError", { reason: problemText(cliQuery.error) })}
          </div>
        </Card>
      </div>
    );
  }

  return (
    <CliSessionView
      session={cliQuery.data}
      linkedWork={undefined}
      backLabel={backLabel}
      onBack={onBack}
      onOpenWork={() => undefined}
      onSendTurn={handleSendTurn}
      onResume={handleResume}
      onInterrupt={handleInterrupt}
      onTakeover={handleTakeover}
      onApproval={handleApproval}
    />
  );
}

/** С чем запустили: поля сценария словами. */
function Given({ unit, scenario }: { unit: Unit; scenario: Unit }) {
  const { label } = useFieldText();
  const valueText = useValueText();
  const params = Object.entries((unit.properties["params"] ?? {}) as Record<string, unknown>);
  const { all } = taskOf(scenario);
  if (!params.length) return null;
  return (
    <dl className="wk-given">
      {params.map(([code, v]) => {
        const schema = all.find(([x]) => x === code)?.[1] ?? {};
        return (
          <Fragment key={code}>
            <dt>{label(code, schema)}</dt>
            <dd>{valueText(schema, v)}</dd>
          </Fragment>
        );
      })}
    </dl>
  );
}

interface FlowProps {
  run: Run & { fire: NonNullable<Run["fire"]> };
  text: TraceText;
  rule: Rule | undefined;
  words: RuleWords;
  name: string;
  cliByWorkUid: ReadonlyMap<string, CliStepInfo>;
  cliByTaskUid: ReadonlyMap<string, CliStepInfo>;
  summaryByWorkUid: ReadonlyMap<string, string>;
  summaryByTaskUid: ReadonlyMap<string, string>;
  onOpenCli: (workId: string) => void;
}
function Flow({
  run: { fire },
  text,
  rule,
  words,
  name,
  cliByWorkUid,
  cliByTaskUid,
  summaryByWorkUid,
  summaryByTaskUid,
  onOpenCli,
}: FlowProps) {
  const t = useT();
  const look = useView((s) => s.traceLook);
  const fill = useFill(fire, rule?.name ?? name, words);
  return (
    <>
      <TraceLook />
      {look === "scheme" ? (
        <FireScheme fire={fire} text={text} fill={fill} steps={rule?.steps ?? []} />
      ) : fire.steps.length ? (
        <TraceList
          items={traceOf(fire.steps)}
          cliByWorkUid={cliByWorkUid}
          cliByTaskUid={cliByTaskUid}
          summaryByWorkUid={summaryByWorkUid}
          summaryByTaskUid={summaryByTaskUid}
          onOpenCli={onOpenCli}
          {...{ fire, text, fill }}
        />
      ) : (
        <p className="sub">{t("rules.trace.noSteps")}</p>
      )}
    </>
  );
}

/** Хода система больше не хранит: остались сами задания и их исходы. */
function Kept({
  steps,
  running,
  text,
  onOpenCli,
}: {
  steps: readonly Unit[] | undefined;
  running: boolean;
  text: TraceText;
  onOpenCli: (workId: string) => void;
}) {
  const t = useT();
  if (!steps) return null;
  // Пока запуск идёт, дочерние шаги ещё могут создаваться в 11-auto
  if (!steps.length) return <p className="sub">{t(running ? "agt.run.startingStep" : "work.run.noTasks")}</p>;
  return (
    <>
      <p className="sub">{t(running ? "agt.run.inProgressSteps" : "work.run.noTrace")}</p>
      <ul className="rl-tl">
        {steps.map((u) => {
          const { state, outcome, reason } = workOf(u);
          const { hasCli, workId, cliHint, summary, taskUid } = childWorkMeta(u);
          return (
            <TaskLine
              key={u.uid}
              name={u.name}
              task={taskUid}
              look={state === "cancelled" ? "cancelled" : (outcome ?? "now")}
              why={text.message(reason) || summary}
              cliWorkId={hasCli ? workId : undefined}
              cliHint={hasCli ? cliHint : undefined}
              onOpenCli={hasCli ? onOpenCli : undefined}
            />
          );
        })}
      </ul>
    </>
  );
}

const over = (e: unknown) =>
  e instanceof ApiError &&
  e.problem?.code === "NOT_RUNNABLE" &&
  (e.problem.params?.["reason"] as RuleMessage | undefined)?.code === "over";
/** Отменить запуск или задание, которое система выполняет сейчас. */
function Stop({ run, unit, name }: { run: Run; unit: Unit; name: string }) {
  const t = useT();
  const { kinds, can } = useSystem();
  const act = useAct();
  // Что отменяют, решено при открытии окна: за это время сценарий мог перейти к другому заданию
  const [asked, setAsked] = useState<{ what: "run" | "task"; uid: string; name: string; waits: boolean } | null>(null);
  const kind = kinds.get(unit.kind);
  if (!can("runUnitAction") || !kind || !unitActions(kind).some((a) => a.id === CANCEL)) return null;
  const at = waitingOf(run.fire);
  const task = at?.label?.params["name"];
  const cancel = async ({ what, uid }: NonNullable<typeof asked>) => {
    const call = createAction<UnitActionRequest, UnitActionResult | Operation>((body) =>
      runUnitAction(uid, CANCEL, body),
    );
    const res = await act(
      ["units", "ruleFires"],
      async () => {
        const answer = await call({});
        if ("result" in answer) return;
        const op = await track(t(`work.run.cancelDo.${what}`), answer);
        const failed = op.items.find((i) => i.state === "fail");
        if (failed) throw new ApiError(422, { code: failed.code ?? "VALIDATION_FAILED", message: "" });
      },
      (e) => (over(e) ? t(`work.run.over.${what}`) : undefined),
    );
    if (res) toast(t(`work.run.cancelled.${what}`));
  };
  return (
    <div className="rl-foot wk-end">
      {at?.deviceId && typeof task === "string" && (
        <Button
          small
          title={t("work.run.cancelHint.task")}
          onClick={() => setAsked({ what: "task", uid: at.deviceId ?? "", name: task, waits: false })}
        >
          {t("work.run.cancel.task")}
        </Button>
      )}
      <Button
        small
        title={t("work.run.cancelHint.run")}
        onClick={() => setAsked({ what: "run", uid: unit.uid, name, waits: run.state === "wait" })}
      >
        {t("work.run.cancel.run")}
      </Button>
      {asked && (
        <Confirm
          title={t(`work.run.cancelAsk.${asked.what}`)}
          action={t(`work.run.cancelDo.${asked.what}`)}
          cancel={t("work.run.keep")}
          onConfirm={() => void cancel(asked)}
          onClose={() => setAsked(null)}
        >
          <p>{t(`work.run.cancelText.${asked.waits ? "wait" : asked.what}`, { name: asked.name })}</p>
        </Confirm>
      )}
    </div>
  );
}
