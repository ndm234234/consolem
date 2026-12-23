import { useEffect, useEffectEvent } from "react";
import { useWorkplace } from "../core/workplace";
import { useExit } from "./login/useExit";

const MINUTE = 60_000;

/** «Выйти из системы через»: оператор не трогает мышь и клавиши — консоль закрывает сессию и уходит к входу. */
export function useIdleExit() {
  const minutes = Number(useWorkplace()["ses.logout"] ?? 0);
  const exit = useExit();
  const on = !!minutes && exit !== null;
  const leave = useEffectEvent(() => exit?.expire(false));
  useEffect(() => {
    if (!on) return;
    let timer: ReturnType<typeof setTimeout>;
    const wait = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        leave();
      }, minutes * MINUTE);
    };
    const events = ["keydown", "pointerdown", "pointermove", "wheel"] as const;
    for (const e of events) window.addEventListener(e, wait, { passive: true });
    wait();
    return () => {
      clearTimeout(timer);
      for (const e of events) window.removeEventListener(e, wait);
    };
  }, [on, minutes]);
}
