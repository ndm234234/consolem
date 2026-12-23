import { use } from "react";
import { useT } from "../../../core/i18n/I18n";
import { Icon } from "../../../ui/Icon";
import { GroupedSelect } from "../editor/GroupedSelect";
import { AddPill, PlusSelect } from "../editor/PlusSelect";
import { pathOf, type Slot } from "../stepTree";
import { SchemeEditContext } from "./edit";

interface Props {
  slot: Slot;
  /** line — на линии между шагами; first — перед первым пунктом повтора; branch — в начале ветки; end — «+ Действие» в конце */
  look: "line" | "first" | "branch" | "end";
}
/** Место для шага: «+» добавляет действие, а пока шаг переносят — принимает его. */
export function SlotView({ slot, look }: Props) {
  const t = useT();
  const edit = use(SchemeEditContext);
  if (!edit) return null;
  const { moving, over, of } = edit;
  const n = edit.numberAt(slot);
  const why = moving && edit.why(slot);
  const first = t(of === "work" ? "rules.work.add" : "rules.then.add");
  return (
    <span className={`rch-slot ${look}`} ref={edit.spot(slot)}>
      {moving ? (
        <button
          type="button"
          className={["st-plus", why ? "no" : "here", over === pathOf(slot) && "on"].filter(Boolean).join(" ")}
          disabled={why !== null}
          aria-label={t("rules.move.here", { n })}
          title={why ? t(`rules.move.no.${why}`, { of }) : t("rules.move.here", { n })}
          onClick={() => edit.place(slot)}
        >
          <Icon name="arrow-down" />
        </button>
      ) : look === "end" ? (
        <AddPill text={t("rules.flow.addStep", { of })}>
          <GroupedSelect
            label={first}
            value=""
            first={`${first}…`}
            unknown=""
            options={edit.options(slot)}
            onChange={(id) => edit.add(slot, id)}
          />
        </AddPill>
      ) : (
        <PlusSelect
          label={t("rules.insert.at", { n, of })}
          first={first}
          options={edit.options(slot)}
          onChange={(id) => edit.add(slot, id)}
        />
      )}
    </span>
  );
}
