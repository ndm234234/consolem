import { useT } from "../../../core/i18n/I18n";

/** Длительность словами: «3 ч 10 мин». */
export function useSpan() {
  const t = useT();
  return (sec: number) => {
    const all = Math.round(sec / 60);
    const [h, m] = [Math.floor(all / 60), all % 60];
    return h ? t(m ? "check.h" : "check.hOnly", { h, m }) : t("check.m", { m });
  };
}
