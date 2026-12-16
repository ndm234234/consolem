import { runUnitAction } from "../../../core/api/gen/contract";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { Button } from "../../../ui/Button";
import { toast } from "../../../ui/toasts";
import { uuid } from "../../../core/uuid";

const COMMANDS = {
  close: { state: true },
  open: { state: false },
  pulse: { state: true, pulseMs: 1000 },
};
type Command = keyof typeof COMMANDS;

/** Реле камеры: замкнуть, разомкнуть, импульс. */
export function Relays({ relays }: { relays: Unit[] }) {
  const t = useT();
  const problemText = useProblemText();
  if (!relays.length) return <p className="sub">{t("view.relays.empty")}</p>;
  const run = async ({ uid, name }: Unit, command: Command) => {
    try {
      await runUnitAction(uid, "output", { params: COMMANDS[command], idempotencyKey: uuid() });
      toast(t(`view.relay.${command}.done`, { name }));
    } catch (e) {
      toast(problemText(e));
    }
  };
  return (
    <table className="ca-tbl vw-relays">
      <tbody>
        {relays.map((relay) => {
          const off = relay.status?.link === "offline";
          return (
            <tr key={relay.uid}>
              <td>{relay.name}</td>
              <td className="ca-x">
                {(Object.keys(COMMANDS) as Command[]).map((command) => (
                  <Button
                    key={command}
                    small
                    disabled={off}
                    title={off ? t("view.relay.offline") : undefined}
                    onClick={() => void run(relay, command)}
                  >
                    {t(`view.relay.${command}`)}
                  </Button>
                ))}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
