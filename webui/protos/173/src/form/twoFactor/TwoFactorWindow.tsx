import { DisableWindow } from "./DisableWindow";
import { EnableWindow, type Target } from "./EnableWindow";

/** Окно одного пользователя: включить или выключить вход по коду. */
export function TwoFactorWindow({ what, ...rest }: { what: "on" | "off"; user: Target; onClose: () => void }) {
  return what === "on" ? <EnableWindow {...rest} /> : <DisableWindow {...rest} />;
}
