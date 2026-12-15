import { useContext, useEffect, useId } from "react";
import { holdIn } from "../core/draft/blocks";
import { BlockAt } from "./useBlock";

/** В блоке есть набранное, которое в план не пошло: блок даёт его отменить. */
export function Held() {
  const id = useId();
  const block = useContext(BlockAt);
  const { owner, tab, id: name } = block ?? {};
  useEffect(() => {
    if (owner === undefined || tab === undefined || name === undefined) return;
    return holdIn(id, { owner, tab, id: name });
  }, [id, owner, tab, name]);
  return null;
}
