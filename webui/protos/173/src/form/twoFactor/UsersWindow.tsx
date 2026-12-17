import "./twoFactor.css";
import { useState } from "react";
import { KeysWindow } from "./KeysWindow";
import { PickWindow } from "./PickWindow";
import type { Person } from "./queries";

/** «Вход по коду у пользователей»: выбрать пользователей, затем показать их ключи и включить. */
export function UsersWindow({ onClose }: { onClose: () => void }) {
  const [chosen, setChosen] = useState<readonly Person[] | null>(null);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  return chosen ? (
    <KeysWindow people={chosen} onBack={() => setChosen(null)} onClose={onClose} />
  ) : (
    <PickWindow picked={picked} onPick={setPicked} onEnable={setChosen} onClose={onClose} />
  );
}
