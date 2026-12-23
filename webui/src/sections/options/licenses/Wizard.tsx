import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import type { LicenseKey, Unit } from "../../../core/api/gen/contract.schemas";
import { chooseDomain, useDomainChoice } from "../../../core/domain/domain";
import { useT } from "../../../core/i18n/I18n";
import { Button } from "../../../ui/Button";
import { WizardWindow } from "../../../ui/WizardWindow";
import { DetachConfirm } from "./Confirms";
import { dropWizard, editWizard, landOn, type KeyDraft } from "./draft";
import { cardOf, patchOf } from "./model";
import { activate, isReady, type Source } from "./source";
import { StepDomains } from "./StepDomains";
import { StepKey } from "./StepKey";
import { StepLimits } from "./StepLimits";
import { StepReview } from "./StepReview";
import { useErrorText } from "./useErrorText";
import { useKeyChanges } from "./useLicenses";
import { productOf, type Words } from "./useWords";

export const STEPS = ["key", "domains", "limits", "review"] as const;

interface Props {
  draft: KeyDraft;
  keys: readonly LicenseKey[];
  domains: readonly Unit[];
  words: Words;
  onCancel: () => void;
  onClose: () => void;
}
/** Ключ → домены → лимиты → проверка. Новый ключ сервер активирует на первом шаге: только тогда известно, что в нём. */
export function Wizard({ draft, keys, domains, words, onCancel, onClose }: Props) {
  const t = useT();
  const choice = useDomainChoice();
  const { write, refresh } = useKeyChanges();
  const { keyId, version, isNew, step, source, chosen, limits } = draft;
  const found = keys.find((k) => k.id === keyId);
  const key = found ? { ...found, version } : null;
  const [asking, setAsking] = useState(false);
  const setStep = (next: number) => editWizard({ step: next });
  const adding = useMutation({
    mutationFn: () => activate(source),
    onSuccess: async (next) => {
      await refresh();
      const mark = source.way === "offline" && !chosen.includes(source.domain) ? [source.domain] : [];
      editWizard({ keyId: next.id, version: next.version, isNew: true, step: 1, chosen: [...chosen, ...mark] });
    },
  });
  const addError = useErrorText(adding.error);
  const writeError = useErrorText(write.error);

  const features = key ? cardOf(key, domains).features.filter((f) => f.total !== 0) : [];
  const bad = chosen.length > 1 && features.some((f) => chosen.some((id) => limits[f.code]?.[id] === ""));
  const reachable = (i: number) => i === 0 || (!!key && (i === 1 || (chosen.length > 0 && (i === 2 || !bad))));
  const activating = step === 0 && !key;
  const last = step === STEPS.length - 1;
  const busy = adding.isPending || write.isPending;
  const why =
    activating && !isReady(source) && source.way !== "free"
      ? t(`lic.wz.need.${source.way}`)
      : step === 1 && !chosen.length
        ? t("lic.wz.need.domain")
        : step === 2 && bad
          ? t("lic.wz.need.limit")
          : "";
  const removed = domains.map((d) => d.uid).filter((id) => key?.domainIds.includes(id) && !chosen.includes(id));
  const save = () => {
    if (!key) return;
    const patch = patchOf(key, domains, chosen, limits);
    write.mutate(
      { key, patch, done: t("lic.wz.saved", { x: key.serial }) },
      {
        onSuccess: () => {
          if (choice !== null && !chosen.includes(choice)) chooseDomain(null);
          dropWizard();
          landOn(key.id);
        },
      },
    );
  };
  const next = () => {
    if (activating) adding.mutate();
    else if (!last) setStep(step + 1);
    else if (removed.length) setAsking(true);
    else save();
  };
  const props = { keys, domains, words, chosen, limits, features };
  const sum = [key ? productOf(key) : t("lic.wz.new"), chosen.length > 0 && t("lic.domains", { n: chosen.length })];
  return (
    <>
      <WizardWindow
        className="wz-m"
        title={key && !isNew ? t("lic.wz.title", { x: key.serial }) : t("lic.wz.new")}
        steps={STEPS.map((id, i) => ({ id, label: t(`lic.wz.step.${id}`), reach: reachable(i) }))}
        current={STEPS[step] ?? "key"}
        onStep={(id) => setStep(STEPS.findIndex((s) => s === id))}
        closeLabel={t("lic.wz.close")}
        onClose={onClose}
        foot={
          <>
            <Button onClick={onCancel}>{t("common.cancel")}</Button>
            <span className="tfoot-gap" />
            <span className="dc-sum">
              {why ? <span className="lic-warn">{why}</span> : sum.filter(Boolean).join(" · ")}
            </span>
            {step > 0 && <Button onClick={() => setStep(step - 1)}>{t("common.back")}</Button>}
            <Button
              primary
              busy={busy}
              disabled={activating ? !isReady(source) : !reachable(Math.min(step + 1, STEPS.length - 1))}
              onClick={next}
            >
              {t(activating ? (busy ? "lic.wz.activating" : "lic.wz.activate") : last ? "lic.wz.save" : "lic.wz.next")}
            </Button>
          </>
        }
      >
        <section className="cp-col">
          <div className="cp-scroll wz-scroll">
            {step === 0 && (
              <StepKey
                licenseKey={key}
                isNew={isNew}
                domains={domains}
                words={words}
                busy={busy}
                error={addError}
                source={source}
                lost={draft.lost === "serial"}
                onChange={(values: Partial<Source>) => {
                  adding.reset();
                  editWizard({ source: { ...source, ...values } });
                }}
              />
            )}
            {step === 1 && <StepDomains {...props} licenseKey={key} onChange={(ids) => editWizard({ chosen: ids })} />}
            {step === 2 && <StepLimits {...props} onChange={(next) => editWizard({ limits: next })} />}
            {step === 3 && key && <StepReview {...props} licenseKey={key} removed={removed} onStep={setStep} />}
            {step > 0 && write.error && (
              <p className="lw-err" role="alert">
                {writeError}
              </p>
            )}
          </div>
        </section>
      </WizardWindow>
      {asking && key && (
        <DetachConfirm
          card={cardOf(key, domains)}
          ids={removed}
          words={words}
          action={t("lic.wz.saveDetach")}
          onConfirm={save}
          onClose={() => {
            setAsking(false);
          }}
        />
      )}
    </>
  );
}
