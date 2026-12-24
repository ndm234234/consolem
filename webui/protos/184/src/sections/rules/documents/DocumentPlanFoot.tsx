import { useState } from "react";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { Icon } from "../../../ui/Icon";
import { toast } from "../../../ui/toasts";
import "../../../ui/block.css";
import { ChangeTable } from "../ChangeTable";
import { buildDocumentChanges, cleanDocumentForSave } from "./documentPlan";
import type { Document } from "./types";

const SHOWN = 2;

export interface DocumentPlanFootProps {
  document: Document;
  draft: Document | null;
  onReset: () => void;
  onApplied?: () => void;
  onApply: (next: Document) => Promise<Document>;
}

export function DocumentPlanFoot({ document, draft, onReset, onApplied, onApply }: DocumentPlanFootProps) {
  const t = useT();
  const problemText = useProblemText();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [applyError, setApplyError] = useState("");

  const changes = buildDocumentChanges(t, document, draft);
  const n = changes.length;
  if (n === 0 || !draft) return null;

  const canApply = draft.name.trim().length > 0;

  const handleReset = () => {
    setOpen(false);
    setApplyError("");
    onReset();
    toast(t("rules.draftReset"));
  };

  const handleApply = async () => {
    if (!canApply) return;
    setApplyError("");
    setBusy(true);
    const prev = structuredClone(document);
    const cleaned = cleanDocumentForSave(document, draft);
    try {
      await onApply(cleaned);
      setOpen(false);
      (onApplied ?? onReset)();
      toast(t("plan.applied", { n }), {
        label: t("common.undo"),
        secs: 8,
        run: () => {
          void onApply(prev)
            .then(() => {
              toast(t("opt.undone"));
            })
            .catch((err: unknown) => {
              toast(t("agt.doc.errSave", { reason: problemText(err) }));
            });
        },
      });
    } catch (err) {
      setApplyError(t("agt.doc.errSave", { reason: problemText(err) }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="main-actions bk-foot card-foot">
      <span className="sub bk-foot-text">
        {t("rules.unapplied")}: <b>{n}</b>{" "}
        {`${t("rules.changesN", { n })} — ${changes
          .slice(0, SHOWN)
          .map((c) => c.label)
          .join(", ")}${n > SHOWN ? "…" : ""}`}
      </span>
      <span className="tfoot-gap" />
      <Button small onClick={handleReset}>
        {t("common.reset")}
      </Button>
      <Button
        small
        primary
        onClick={() => {
          setApplyError("");
          setOpen(true);
        }}
      >
        {t("card.showPlan", { n })}
      </Button>

      {open && (
        <Dialog
          wide
          title={t("plan.titleOf", { name: document.name, n })}
          onClose={() => setOpen(false)}
          foot={
            <>
              <Button className="blk-clear" disabled={busy} onClick={handleReset}>
                <Icon name="trash" /> {t("common.reset")}
              </Button>
              <Button onClick={() => setOpen(false)}>{t("common.back")}</Button>
              <Button primary busy={busy} disabled={!canApply} onClick={() => void handleApply()}>
                {t("plan.apply", { n })}
              </Button>
            </>
          }
        >
          <ChangeTable changes={changes} before={t("plan.was")} after={t("plan.will")} />
          {!canApply && (
            <div className="nt bk-warn" role="alert">
              <Icon name="triangle-alert" /> {t("agt.doc.errName")}
            </div>
          )}
          {applyError && (
            <div className="nt err" role="alert">
              {applyError}
            </div>
          )}
          {canApply && (
            <p className="sub" style={{ marginBlock: "10px 0" }}>
              {t("agt.doc.planNote")}
            </p>
          )}
        </Dialog>
      )}
    </div>
  );
}
