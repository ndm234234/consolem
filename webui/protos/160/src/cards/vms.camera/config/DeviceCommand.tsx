import { useEffect, useEffectEvent } from "react";
import { useStore } from "zustand";
import { createAction } from "../../../core/api/action";
import { runUnitAction } from "../../../core/api/gen/contract";
import type { Operation, Unit, UnitActionRequest, UnitActionResult } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import type { MessageKey } from "../../../core/i18n/languages";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { toast } from "../../../ui/toasts";
import { useSendMode } from "../sendMode";
import { asked, clearAsked, whyNot, type Command } from "./command";
import { ConfigDialog } from "./ConfigDialog";
import { readReported } from "./configRows";

const NAMES = { defaults: "cam.cfg.reset", readConfig: "cam.cfg.load" } as const satisfies Record<Command, MessageKey>;

/** Команда из меню камеры: спросить камеру, показать окно. */
export function DeviceCommand({ unit }: { unit: Unit }) {
  const t = useT();
  const problemText = useProblemText();
  const mode = useSendMode(unit);
  const { uid, command, reported } = useStore(asked);
  const waits = uid === unit.uid && !reported ? command : undefined;
  const ask = useEffectEvent(async (what: Command) => {
    clearAsked();
    const why = whyNot(what, unit, mode);
    if (why) {
      toast(t(why));
      return;
    }
    const run = createAction<UnitActionRequest, UnitActionResult | Operation>((body) =>
      runUnitAction(unit.uid, what, body),
    );
    try {
      const answer = await run({ params: {} });
      asked.setState({ uid: unit.uid, command: what, reported: readReported("result" in answer ? answer.result : {}) });
    } catch (e) {
      toast(`${t(NAMES[what])}: ${problemText(e)}`);
    }
  });
  useEffect(() => {
    if (waits) void ask(waits);
  }, [waits]);
  if (uid !== unit.uid || !command || !reported) return null;
  return <ConfigDialog unit={unit} mode={mode} command={command} reported={reported} onClose={clearAsked} />;
}
