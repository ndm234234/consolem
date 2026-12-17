import { useMemo, useState, type ReactNode } from "react";
import { useT } from "../core/i18n/I18n";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { WizardWindow } from "../ui/WizardWindow";
import "./copyWizard.css";
import { PlanSlot } from "./planSlot";

export type CopyAt = "what" | "whom";
interface Props {
  title: string;
  at: CopyAt;
  onAt: (at: CopyAt) => void;
  /** Что отмечено, словами */
  chosen: readonly string[];
  /** Сколько получателей отмечено */
  count: number;
  /** Получателей больше, чем сервер берёт за раз */
  tooMany?: boolean;
  /** На шаге «Что копировать» два столбца */
  wide?: boolean;
  /** Консоль собирает план: окно ждёт; строка говорит, что она делает */
  busy: boolean;
  status?: string | undefined;
  warn?: string;
  /** Собрать план; он придёт в plan */
  onPlan: () => void;
  /** Выбор изменят: план больше не годится */
  onUnplan: () => void;
  onClose: () => void;
  what: ReactNode;
  whom: ReactNode;
  /** Готовый план: PlanFrame со своими кнопками */
  plan: ReactNode;
}
/** «Применить к другим…» по шагам: что копировать → кому → план. */
export function CopyWizard(props: Props) {
  const { title, at, onAt, chosen, count, tooMany = false, wide = false, busy, status, warn } = props;
  const { onPlan, onUnplan, onClose, what, whom, plan } = props;
  const t = useT();
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [sending, setSending] = useState(false);
  const wizard = useMemo(() => ({ foot: slot, onBusy: setSending }), [slot]);
  const still = !busy && !sending;
  const planned = plan !== null;
  const step = planned ? "plan" : at;
  const some = chosen.length > 0;
  const ready = some && count > 0 && !tooMany;
  const go = (id: CopyAt) => {
    onUnplan();
    onAt(id);
  };
  const hint = at === "what" ? (some ? "" : t("copy.pickWhat")) : count ? "" : t("copy.wz.pickWhom");
  return (
    <WizardWindow
      title={title}
      steps={[
        { id: "what", label: t("copy.what"), reach: still },
        { id: "whom", label: t("copy.whom"), reach: some && still },
        { id: "plan", label: t("bulk.plan"), reach: planned || (ready && !busy) },
      ]}
      current={step}
      onStep={(id) => {
        if (id === step) return;
        if (id === "plan") onPlan();
        else go(id === "whom" ? "whom" : "what");
      }}
      note=""
      className={step === "what" ? (wide ? "dc-w-what" : "wz-m") : `cw-${step}`}
      closeLabel={t("common.close")}
      onClose={onClose}
      foot={
        <>
          <Button onClick={onClose}>{t("common.cancel")}</Button>
          {!planned && at === "whom" && warn && !busy && (
            <span className="cp-foot-note">
              <Icon name="triangle-alert" /> {warn}
            </span>
          )}
          <span className="tfoot-gap" />
          <span className="dc-sum" role="status">
            {busy ? status : !planned && hint}
          </span>
          {!planned && at === "whom" && (
            <Button disabled={busy} onClick={() => onAt("what")}>
              {t("common.back")}
            </Button>
          )}
          {!planned && (
            <Button
              primary
              busy={busy}
              disabled={at === "what" ? !some : !ready}
              onClick={at === "what" ? () => onAt("whom") : onPlan}
            >
              {at === "what" ? t("det.wz.next") : t("card.showPlan", { n: count })}
            </Button>
          )}
          <span ref={setSlot} className="cw-foot" />
        </>
      }
    >
      {/* Шаги не размонтируются: поиск, фильтр и прокрутка на месте, когда к шагу вернулись */}
      <div className={wide ? "cw-page cw-two" : "cw-page"} hidden={step !== "what"} inert={busy}>
        {what}
      </div>
      <div className="cw-page" hidden={step !== "whom"} inert={busy}>
        <div className="cw-sum">
          <span>{t("copy.wz.sum", { list: chosen.join(", ") })}</span>
          <button type="button" className="lk lk-act" onClick={() => onAt("what")}>
            {t("det.wz.change")}
          </button>
        </div>
        {whom}
      </div>
      {planned && <PlanSlot value={wizard}>{plan}</PlanSlot>}
    </WizardWindow>
  );
}
