import { useLayoutEffect, useRef, type ComponentProps } from "react";
import { arrive } from "../../../ui/arrive";
import { useView } from "../view";

interface Props extends ComponentProps<"div"> {
  /** Адрес пункта: «when:0», «cond:1», «start», «then:3Б.2» */
  at: string;
}
/** Строка пункта в списке: узел схемы её открывает — она на экране, моргает и берёт фокус. */
export function Row({ at, className, ...props }: Props) {
  const here = useView((s) => (s.goTo?.row === at ? s.goTo : null));
  const line = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (here && line.current) arrive(line.current);
  }, [here]);
  return (
    <div {...props} ref={line} className={[className, here && "acc-flash"].filter(Boolean).join(" ") || undefined} />
  );
}
