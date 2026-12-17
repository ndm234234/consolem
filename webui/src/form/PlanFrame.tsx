import { useContext, useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Dialog } from "../ui/Dialog";
import { PlanSlot } from "./planSlot";

interface Props {
  title: string;
  onClose: () => void;
  /** План уходит на сервер: из мастера к прежним шагам не вернуться */
  busy: boolean;
  foot: ReactNode;
  children: ReactNode;
}
/** План: шаг мастера, если он открыт в мастере, иначе своё окно. */
export function PlanFrame({ title, onClose, busy, foot, children }: Props) {
  const wizard = useContext(PlanSlot);
  const onBusy = wizard?.onBusy;
  useEffect(() => {
    onBusy?.(busy);
    return () => onBusy?.(false);
  }, [onBusy, busy]);
  if (!wizard)
    return (
      <Dialog wide title={title} onClose={onClose} foot={foot}>
        {children}
      </Dialog>
    );
  return (
    <section className="cw-page cw-plan-body">
      <h4 className="cw-plan-h">{title}</h4>
      {children}
      {wizard.foot && createPortal(foot, wizard.foot)}
    </section>
  );
}
