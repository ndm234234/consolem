import { use } from "react";
import { useT } from "../../../core/i18n/I18n";
import { Icon } from "../../../ui/Icon";
import { GroupedSelect } from "../editor/GroupedSelect";
import { PlusSelect } from "../editor/PlusSelect";
import { pathOf, type Slot } from "../stepTree";
import { SchemeEditContext } from "./edit";

interface Props {
  slot: Slot;
  /** line — на линии между шагами; branch — в начале ветки; end — «Добавить действие…» в конце правила */
  look: "line" | "branch" | "end";
}
/** Место для шага: «+» добавляет действие, а пока шаг переносят — принимает его. */
export function SlotView({ slot, look }: Props) {
  const t = useT();
  const edit = use(SchemeEditContext);
  if (!edit) return null;
  const { moving, over } = edit;
  const n = edit.numberAt(slot);
  const label = t("rules.insert.at", { n });
  const why = moving && edit.why(slot);
  return (
    <span className={`rch-slot ${look}`} ref={edit.spot(slot)}>
      {moving ? (
        <button
          type="button"
          className={["st-plus", why ? "no" : "here", over === pathOf(slot) && "on"].filter(Boolean).join(" ")}
          disabled={why !== null}
          aria-label={t("rules.move.here", { n })}
          title={why ? t(`rules.move.no.${why}`) : t("rules.move.here", { n })}
          onClick={() => edit.place(slot)}
        >
          <Icon name="arrow-down" />
        </button>
      ) : look === "end" ? (
        <span className="rl-addev">
          <GroupedSelect
            label={t("rules.then.add")}
            value=""
            first={`${t("rules.then.add")}…`}
            unknown=""
            options={edit.options(slot)}
            onChange={(id) => edit.add(slot, id)}
          />
        </span>
      ) : (
        <PlusSelect label={label} options={edit.options(slot)} onChange={(id) => edit.add(slot, id)} />
      )}
    </span>
  );
}
