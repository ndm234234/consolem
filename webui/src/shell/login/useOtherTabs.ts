import { useEffect, useEffectEvent } from "react";
import { onLeft } from "../../core/personal";
import { answerTabs } from "./tabs";
import { unsaved, useExit } from "./useExit";

/** Другие вкладки этой консоли: ответить им о незаконченном и уйти к входу, когда в одной из них нажали «Выйти». */
export function useOtherTabs() {
  const exit = useExit();
  const follow = useEffectEvent(() => exit?.follow());
  useEffect(() => onLeft(() => follow()), []);
  useEffect(() => answerTabs(unsaved), []);
}
