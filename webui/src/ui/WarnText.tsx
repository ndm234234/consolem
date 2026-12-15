import { Fragment } from "react";
import { Icon } from "./Icon";

/** Текст, где знак «⚠» (удалённое устройство, битая ссылка) — цветным значком. В подсказках остаётся сам знак. */
export function WarnText({ text }: { text: string }) {
  return text.split(/⚠️?\s?/u).map((part, i) => (
    <Fragment key={i}>
      {i > 0 && (
        <span className="ic-warn-w">
          <Icon name="triangle-alert" />
        </span>
      )}
      {part}
    </Fragment>
  ));
}
