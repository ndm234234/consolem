import { Dialog as Base } from "@base-ui/react/dialog";
import { useEffect, useRef, type ReactNode } from "react";
import { useT } from "../core/i18n/I18n";
import { openDialogs } from "./Dialog";
import { Icon } from "./Icon";
import { useFocusBack } from "./pressed";
import { StepBar, type WizardStep } from "./WizardWindow";
import { useWindowFrom } from "./useBlock";

interface Props {
  title: string;
  /** Ширина окна: s, m, l, xl; tall — во всю высоту, split — в две колонки */
  size: string;
  steps?: { list: readonly WizardStep[]; current: string; onStep: (id: string) => void };
  /** Подсказка крестика */
  closeTip?: string;
  /** Esc закрывает. У мастера — нет: он прятал бы начатое */
  esc?: boolean;
  onClose: () => void;
  foot: ReactNode;
  children: ReactNode;
}
const FIELD = "input:not([type=checkbox]):not([type=radio]):not([disabled]):not([hidden]), textarea";
/** Окно под шапкой экрана: крестик, шаги, подвал. Щелчок мимо его не закрывает. */
export function MaskWindow({ title, size, steps, closeTip, esc = false, onClose, foot, children }: Props) {
  const t = useT();
  const body = useRef<HTMLDivElement>(null);
  const step = steps?.current;
  const focusBack = useFocusBack();
  useEffect(() => {
    const add = (n: number) => openDialogs.setState((s) => ({ count: s.count + n }));
    add(1);
    return () => add(-1);
  }, []);
  useWindowFrom();
  useEffect(() => {
    if (body.current) body.current.scrollTop = 0;
    body.current?.querySelector<HTMLElement>(FIELD)?.focus();
  }, [step]);
  return (
    <Base.Root
      open
      onOpenChange={(_, { reason }) => {
        if (esc && reason === "escape-key") onClose();
      }}
    >
      <Base.Portal>
        <Base.Viewport className="mask wz-mask open">
          <Base.Popup
            className={`dr acc-wiz wz-win ${size.replace(/\b(?=\w)/g, "wz-")}`}
            initialFocus={() => body.current?.querySelector<HTMLElement>("input, textarea") ?? true}
            {...focusBack}
          >
            <div className="dh">
              <Base.Title render={<b />}>{title}</Base.Title>
              <span className="wz-tools">
                <button
                  type="button"
                  className="dc-x"
                  aria-label={t("common.close")}
                  title={closeTip ?? t("common.close")}
                  onClick={onClose}
                >
                  <Icon name="x" />
                </button>
              </span>
            </div>
            <div className="wz-bar">
              {steps && <StepBar steps={steps.list} current={steps.current} onStep={steps.onStep} />}
            </div>
            <div className="db" ref={body}>
              {children}
            </div>
            <div className="df">{foot}</div>
          </Base.Popup>
        </Base.Viewport>
      </Base.Portal>
    </Base.Root>
  );
}
