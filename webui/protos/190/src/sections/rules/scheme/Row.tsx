import { use, useId, useLayoutEffect, useRef, type ComponentProps } from "react";
import { arrive } from "../../../ui/arrive";
import { Grow } from "../../../ui/Grow";
import { Icon } from "../../../ui/Icon";
import { RowProblems } from "../rowProblems";
import { useView } from "../view";
import "./edit.css";

interface Props extends ComponentProps<"div"> {
  /** Адрес пункта: «when:0», «cond:1», «start», «then:3Б.2» */
  at: string;
}
/** Строка пункта в списке: узел схемы её открывает — она на экране, моргает и берёт фокус. Ошибка пункта — в ней же. */
export function Row({ at, className, children, ...props }: Props) {
  const here = useView((s) => (s.goTo?.row === at ? s.goTo : null));
  const problem = use(RowProblems).get(at);
  const id = useId();
  const line = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (here && line.current) arrive(line.current);
  }, [here]);
  const own = at !== "start";
  return (
    <div
      {...props}
      {...(problem !== undefined && { "aria-describedby": id })}
      ref={line}
      className={
        [className, own && "rl-own", problem !== undefined && "rl-wrong", here && "acc-flash"]
          .filter(Boolean)
          .join(" ") || undefined
      }
    >
      {children}
      {own && (
        <div className="st-errs">
          <Grow>
            {problem !== undefined && (
              <div className="st-err" id={id}>
                <Icon name="triangle-alert" /> {problem}
              </div>
            )}
          </Grow>
        </div>
      )}
    </div>
  );
}
