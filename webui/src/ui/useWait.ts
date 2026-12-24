import { useEffect, useState } from "react";

const LONGEST = 10_000;

/** Ждать ли ещё чтения, от которого зависит место строк. Не дольше 10 с: лучше сдвиг, чем строки, которых нет. */
export function useWait(waits: boolean): boolean {
  const [over, setOver] = useState(false);
  useEffect(() => {
    if (!waits) return;
    const timer = setTimeout(() => setOver(true), LONGEST);
    return () => {
      clearTimeout(timer);
      setOver(false);
    };
  }, [waits]);
  return waits && !over;
}
