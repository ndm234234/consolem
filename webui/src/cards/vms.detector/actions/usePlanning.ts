import { useEffect, useRef, useState } from "react";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { toast } from "../../../ui/toasts";
import type { Plan, Progress, Watch } from "./usePlan";

/** Сборка плана: ход чтения и сам план. Окно закрыли — чтение кончается. */
export function usePlanning() {
  const problemText = useProblemText();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);
  const start = async (total: number, make: (watch: Watch) => Promise<Plan | null>) => {
    setProgress({ done: 0, total });
    try {
      const made = await make({ alive: () => open.current, onProgress: setProgress });
      if (made) setPlan(made);
    } catch (e) {
      if (open.current) toast(problemText(e));
    }
    if (open.current) setProgress(null);
  };
  return { plan, progress, start, back: () => setPlan(null) };
}
