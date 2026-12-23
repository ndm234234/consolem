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
import { dropExport, isRunning, upsertExport } from "../../form/export/exports";
import { Card } from "../../form/export/fields";
import { fromRequest, hadPassword } from "../../form/export/order";
import { useSizeText } from "../../form/export/words";
import { Button } from "../../ui/Button";
import { Confirm } from "../../ui/Confirm";
import { Icon } from "../../ui/Icon";
import { toast } from "../../ui/toasts";
import { RetryButton } from "./RetryButton";
import { useFileDownload, useJobWords } from "./useExports";

const TONE: Partial<Record<string, string>> = {
  done: "pf-st ok",
  ok: "pf-st ok",
  failed: "pf-st bad",
  fail: "pf-st bad",
};
const toneOf = (state: string) => TONE[state] ?? "pf-st";

/** Задание: ход, части, файлы. */
export function Job({ job, reference }: { job: Export; reference: ExportReference | undefined }) {
  const t = useT();
  const words = useJobWords([job]);
  const { progress, parts, request } = job;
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
        <div className="live-row">
          <span className={toneOf(job.state)}>{t(`exp.state.${job.state}`)}</span>
          <span className="sub">{t("exp.done", { ...progress })}</span>
          <Actions job={job} reference={reference} title={words.title(job)} />
        </div>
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
      <Files job={job} time={words.time} />
    </>
  );
}

function Files({ job, time }: { job: Export; time: (at: string) => string }) {
  const t = useT();
  const { can } = useSystem();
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
  return (
    <Card title={t("exp.files")}>
      <table className="ca-tbl">
        <tbody>
          {job.files.map((file) => (
            <tr key={file.id}>
              <td>{file.name}</td>
              <td>{size(file.sizeBytes)}</td>
              <td>
                <span className="sub">{t("exp.upTo", { x: time(file.expiresAt) })}</span>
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
      <p className="sub">{t("exp.linkNote")}</p>
    </Card>
  );
}

interface ActionsProps {
  job: Export;
  reference: ExportReference | undefined;
  title: string;
}
function Actions({ job, reference, title }: ActionsProps) {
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
      {can("retryExport") && job.parts.some((p) => p.state === "fail" || p.state === "cancel") && (
        <RetryButton job={job} />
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
