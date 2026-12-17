import { useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Dialog } from "../ui/Dialog";
import { PlanSlot } from "./planSlot";

interface Props {
  title: string;
  onClose: () => void;
  foot: ReactNode;
  children: ReactNode;
}
/** План: шаг мастера, если он открыт в мастере, иначе своё окно. */
export function PlanFrame({ title, onClose, foot, children }: Props) {
  const slot = useContext(PlanSlot);
  if (slot === undefined)
    return (
      <Dialog wide title={title} onClose={onClose} foot={foot}>
        {children}
      </Dialog>
    );
  return (
    <section className="cw-page cw-plan-body">
      <h4 className="cw-plan-h">{title}</h4>
      {children}
      {slot && createPortal(foot, slot)}
    </section>
  );
}
