import { useEffect, useRef, type ReactNode } from "react";
import type { Export } from "../../core/api/gen/contract.schemas";
import { usePending } from "../../core/deletion/deletion";
import { startDraft } from "../../form/export/draft";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useArrived } from "../../core/nav/arrived";
import { useNav } from "../../core/nav/nav";
import { failedCameras, isRunning, outcome } from "../../form/export/exports";
import { newOrder } from "../../form/export/order";
import { useReference } from "../../form/export/useOrder";
import { useTreeFilter } from "../../tree/filter";
import { useFoundHere } from "../../tree/foundCount";
import { Button } from "../../ui/Button";
import { Icon, type IconName } from "../../ui/Icon";
import { Marked } from "../../ui/Marked";
import { matches } from "../../ui/pages";
import { useExports, useJobWords, useOpenExport } from "./useExports";

export function ExportList() {
  const t = useT();
  const { can } = useSystem();
  const go = useNav((s) => s.go);
  const jobs = useExports().data;
  const open = useOpenExport();
  const { data: reference } = useReference();
  const words = useJobWords(jobs ?? []);
  const q = useTreeFilter((s) => s.q);
  const found = jobs?.filter((job) => matches(q, words.title(job)));
  useFoundHere((found?.length ?? 0) + (can("createExport") ? 1 : 0));
  return (
    <aside id="aside">
      {can("createExport") && (
        <div className="box">
          <Button
            small
            className="w"
            style={{ marginBlockStart: 6 }}
            onClick={() => {
              if (reference) startDraft(newOrder({}, reference, Date.now()));
              go({ app: "exp" });
            }}
          >
            <Icon name="plus" />
            {t("exp.add")}
          </Button>
        </div>
      )}
      <div className="tree" id="tree">
        {can("createExport") && (
          <Row
            icon="plus"
            on={!open}
            name={t("exp.new")}
            onOpen={() => {
              go({ app: "exp" });
            }}
          />
        )}
        {found?.map((job) => (
          <JobRow
            key={job.id}
            q={q}
            job={job}
            on={job.id === open?.id}
            title={words.title(job)}
            when={words.when(job.parts[0])}
            onOpen={() => {
              go({ app: "exp", job: job.id });
            }}
          />
        ))}
        {jobs?.length === 0 && (
          <p className="sub" style={{ padding: "8px 12px" }}>
            {t("exp.empty")}
          </p>
        )}
      </div>
    </aside>
  );
}

const DOT: Partial<Record<ReturnType<typeof outcome>, string>> = {
  done: "ok",
  partly: "warn",
  failed: "bad",
  queued: "run",
  running: "run",
};
interface JobProps {
  job: Export;
  /** Слова поиска в шапке */
  q: string;
  on: boolean;
  title: string;
  when: string;
  onOpen: () => void;
}
function JobRow({ job, q, on, title, when, onOpen }: JobProps) {
  const t = useT();
  const deleting = usePending(job.id);
  const running = isRunning(job);
  const state = outcome(job);
  return (
    <Row
      icon={job.request.mode === "frame" ? "scan-eye" : "download"}
      on={on}
      name={<Marked text={title} q={q} />}
      sub={when}
      onOpen={onOpen}
    >
      {deleting && <span className="bd off">{t("exp.deleting")}</span>}
      <span className={`exp-dot ${DOT[state] ?? ""}`} title={t(`exp.state.${state}`)}>
        {running && `${String(job.progress.percent)}%`}
        {state === "partly" && t("exp.failedShort", failedCameras(job))}
      </span>
    </Row>
  );
}

interface RowProps {
  icon: IconName;
  on: boolean;
  name: ReactNode;
  sub?: string;
  onOpen: () => void;
  children?: ReactNode;
}
function Row({ icon, on, name, sub, onOpen, children }: RowProps) {
  const row = useRef<HTMLDivElement>(null);
  const landed = useArrived() && on;
  useEffect(() => {
    if (landed) row.current?.scrollIntoView({ block: "nearest" });
  }, [landed]);
  return (
    <div
      ref={row}
      className={["n", on && "on", landed && "acc-flash"].filter(Boolean).join(" ")}
      role="button"
      tabIndex={0}
      aria-current={on ? "page" : undefined}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === "Enter") onOpen();
      }}
    >
      <span className="tw" />
      <span className="ici">
        <Icon name={icon} />
      </span>
      <span className="nm">
        {name}
        {sub && <small className="sub"> {sub}</small>}
      </span>
      {children}
    </div>
  );
}
