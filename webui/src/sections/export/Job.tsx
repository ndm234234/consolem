import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { cancelExport, deleteExport } from "../../core/api/gen/contract";
import type { Export, ExportReference } from "../../core/api/gen/contract.schemas";
import { scheduleDelete, usePending } from "../../core/deletion/deletion";
import { startDraft } from "../../form/export/draft";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import {
  absentCameras,
  dropExport,
  failedCameras,
  failedWords,
  isRunning,
  outcome,
  retryOf,
  upsertExport,
} from "../../form/export/exports";
import { Card } from "../../form/export/fields";
import { fromRequest, hadPassword } from "../../form/export/order";
import { useSizeText } from "../../form/export/words";
import { Button } from "../../ui/Button";
import { Confirm } from "../../ui/Confirm";
import { Icon } from "../../ui/Icon";
import { toast } from "../../ui/toasts";
import { RetryButton } from "./RetryButton";
import { useExports, useFileDownload, useJobWords } from "./useExports";

const TONE: Partial<Record<string, string>> = {
  done: "pf-st ok",
  partly: "pf-st warn",
  ok: "pf-st ok",
  failed: "pf-st bad",
  fail: "pf-st bad",
};
const toneOf = (state: string) => TONE[state] ?? "pf-st";

/** Сколько камер называем в одной строке; все — в «Частях» */
const NAMED = 5;

/** Задание: ход, части, файлы. */
export function Job({ job, reference }: { job: Export; reference: ExportReference | undefined }) {
  const t = useT();
  const words = useJobWords([job]);
  const { progress, parts, request } = job;
  const state = outcome(job);
  const failed = failedCameras(job);
  const jobs = useExports().data ?? [];
  const retry = retryOf(job, jobs);
  const facts = [
    request.comment && t("exp.commentIs", { x: request.comment }),
    job.transcode && t("exp.transcode"),
    request.cameras.some((c) => c.area) && t("exp.withArea"),
    job.enforced?.password && t("exp.policyPassword"),
    job.retryOf && t("exp.isRetry"),
  ].filter(Boolean);
  return (
    <>
      <Card title={t("exp.progress")}>
        <div
          className="exp-bar"
          role="progressbar"
          aria-valuenow={progress.percent}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <i style={{ width: `${String(progress.percent)}%` }} />
        </div>
        <div className="live-row exp-run">
          <span className={toneOf(state)}>{t(`exp.state.${state}`)}</span>
          {isRunning(job) || failed.n === 0 ? (
            <span className="sub">{t("exp.done", { ...progress })}</span>
          ) : (
            // Отмена — не неудача: числа рядом с ней нет
            state !== "cancelled" && <span className="sub">{t("exp.failedCameras", failedWords(job))}</span>
          )}
          <Actions job={job} retry={retry} reference={reference} title={words.title(job)} />
        </div>
        {retry && <Retried retry={retry} jobs={jobs} />}
        <p className="sub">{[t("exp.created", { x: words.time(job.createdAt) }), job.by, ...facts].join(" · ")}</p>
      </Card>
      <Card title={t("exp.parts")}>
        <table className="ca-tbl">
          <thead>
            <tr>
              <th>{t("exp.camera")}</th>
              <th>{t("exp.time")}</th>
              <th>{t("exp.stateTitle")}</th>
            </tr>
          </thead>
          <tbody>
            {parts.map((part, i) => (
              <tr key={i}>
                <td>{words.nameOf(part.uid)}</td>
                <td>{words.when(part)}</td>
                <td>
                  <span className={toneOf(part.state)}>
                    {t(`exp.part.${part.state}`)}
                    {part.state === "run" && ` ${String(part.percent)}%`}
                  </span>
                  {part.code && <span className="sub"> {t(`exp.code.${part.code}`)}</span>}
                  {part.partial && <span className="sub"> {t("exp.partial")}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Files job={job} words={words} />
    </>
  );
}

/** Повтор уже есть: чем он кончился и где повторять дальше. */
function Retried({ retry, jobs }: { retry: Export; jobs: readonly Export[] }) {
  const t = useT();
  const { can } = useSystem();
  // Повторили и его — в нём уже не «Повторить неудачные», а ссылка дальше
  const again = can("retryExport") && !isRunning(retry) && failedCameras(retry).n > 0 && !retryOf(retry, jobs);
  return (
    <p className="sub">
      {t("exp.retried", { state: t(`exp.state.${outcome(retry)}`) })}
      {again && ` ${t("exp.retriedAgain")}`}
    </p>
  );
}

function Files({ job, words }: { job: Export; words: ReturnType<typeof useJobWords> }) {
  const t = useT();
  const { can, feature } = useSystem();
  const size = useSizeText();
  const download = useFileDownload();
  if (!job.files.length)
    return (
      job.state === "expired" && (
        <Card title={t("exp.files")}>
          <p className="sub">{t("exp.filesGone")}</p>
        </Card>
      )
    );
  const password = hadPassword(job, feature);
  // Файл без камеры — общий. У остальных имя камеры стоит в строке файла
  const absent = job.files.some((f) => f.uid === undefined) ? absentCameras(job) : [];
  return (
    <Card title={t("exp.files")}>
      <table className="ca-tbl">
        <tbody>
          {job.files.map((file) => (
            <tr key={file.id}>
              <td>
                {file.name}
                {password === "yes" && (
                  <span className="sub exp-lock">
                    <Icon name="lock" />
                    {t("exp.withPassword")}
                  </span>
                )}
              </td>
              <td>{size(file.sizeBytes)}</td>
              <td>
                <span className="sub">{t("exp.upTo", { x: words.time(file.expiresAt) })}</span>
              </td>
              <td className="ca-x">
                {can("getExportFileLink") && (
                  <Button small primary onClick={() => void download(job, file)}>
                    <Icon name="download" />
                    {t("exp.download")}
                  </Button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {absent.length > 0 && (
        <p className="sub">
          {t("exp.fileWithout", {
            n: absent.length,
            x: [
              absent.slice(0, NAMED).map(words.nameOf).join(", "),
              absent.length > NAMED && t("exp.more", { n: absent.length - NAMED }),
            ]
              .filter(Boolean)
              .join(" "),
          })}
        </p>
      )}
      {password !== "no" && <p className="sub">{t(`exp.filePassword.${password}`, { n: job.files.length })}</p>}
      <p className="sub">{t("exp.linkNote")}</p>
    </Card>
  );
}

interface ActionsProps {
  job: Export;
  retry: Export | undefined;
  reference: ExportReference | undefined;
  title: string;
}
function Actions({ job, retry, reference, title }: ActionsProps) {
  const t = useT();
  const { can, feature } = useSystem();
  const problem = useProblemText();
  const client = useQueryClient();
  const go = useNav((s) => s.go);
  const pending = usePending(job.id);
  const [asking, setAsking] = useState(false);
  const cancel = useMutation({
    mutationFn: () => cancelExport(job.id),
    onSuccess: (next) => {
      upsertExport(client, next);
    },
    onError: (e) => {
      toast(problem(e));
    },
  });
  const remove = async () => {
    try {
      await deleteExport(job.id);
      dropExport(client, job.id);
    } catch (e) {
      toast(problem(e));
    }
  };
  if (isRunning(job))
    return (
      can("cancelExport") && (
        <Button
          small
          busy={cancel.isPending}
          onClick={() => {
            cancel.mutate();
          }}
        >
          {t("exp.cancel")}
        </Button>
      )
    );
  return (
    <>
      {retry ? (
        <Button
          small
          onClick={() => {
            go({ app: "exp", job: retry.id }, { link: true });
          }}
        >
          {t("exp.openRetry")}
        </Button>
      ) : (
        can("retryExport") && failedCameras(job).n > 0 && <RetryButton job={job} />
      )}
      {can("createExport") && reference && (
        <Button
          small
          onClick={() => {
            startDraft({
              ...fromRequest(job.request, t("exp.againFrom"), reference, Date.now()),
              hadPassword: hadPassword(job, feature),
            });
            go({ app: "exp" });
          }}
        >
          {t("exp.again")}
        </Button>
      )}
      {can("deleteExport") && (
        <Button
          small
          disabled={!!pending}
          onClick={() => {
            setAsking(true);
          }}
        >
          <Icon name="trash" />
          {t("exp.delete")}
        </Button>
      )}
      {asking && (
        <Confirm
          title={t("exp.deleteTitle")}
          warn={t("exp.deleteKeep")}
          action={t("exp.delete")}
          count={1}
          onConfirm={() => {
            scheduleDelete([job.id], `«${title}»`, () => void remove());
          }}
          onClose={() => {
            setAsking(false);
          }}
        >
          {t("exp.deleteText")}
        </Confirm>
      )}
    </>
  );
}
